import { describe, expect, it } from 'vitest';
import { inspectGlslProgram } from '../src/rendering/shaders/glsl-diagnostics';

function context(options: { badVertex?: boolean; badFragment?: boolean; badLink?: boolean;
  allocationFailure?: boolean; programFailure?: boolean; lost?: boolean; loseOnLink?: boolean; throwOnCompile?: boolean } = {}) {
  const events: string[] = [];
  const v = {}, f = {}, p = {};
  let lost = !!options.lost;
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
    isContextLost: () => lost,
    createShader: (kind: number) => { events.push('create-' + kind); return kind === 1 ? v : options.allocationFailure ? null : f; },
    shaderSource: () => {},
    compileShader: () => { if (options.throwOnCompile) throw Error('driver exception'); },
    getShaderParameter: (shader: object) => shader === v ? !options.badVertex : !options.badFragment,
    getShaderInfoLog: (shader: object) => shader === v && options.badVertex ? 'vertex error' : shader === f && options.badFragment ? 'fragment error' : '',
    createProgram: () => { events.push('create-program'); return options.programFailure ? null : p; },
    attachShader: () => {},
    linkProgram: () => { events.push('link'); if (options.loseOnLink) lost = true; },
    getProgramParameter: () => !options.badLink,
    getProgramInfoLog: () => options.badLink ? 'varying mismatch' : '',
    deleteShader: (shader: object) => events.push(shader === v ? 'delete-vertex' : 'delete-fragment'),
    deleteProgram: () => events.push('delete-program'),
  };
  return { gl: gl as unknown as WebGL2RenderingContext, events };
}

describe('WG-03 native GLSL diagnostic contract', () => {
  it('links both stages and disposes only its owned temporary resources', () => {
    const { gl, events } = context();
    expect(inspectGlslProgram(gl, 'v', 'f')).toEqual({
      status: 'linked', vertex: { compiled: true, log: '' }, fragment: { compiled: true, log: '' }, linkLog: '',
    });
    expect(events).toEqual(['create-1', 'create-2', 'create-program', 'link', 'delete-program', 'delete-fragment', 'delete-vertex']);
  });
  it('reports both compile diagnostics without attempting to link', () => {
    const { gl, events } = context({ badVertex: true, badFragment: true });
    expect(inspectGlslProgram(gl, 'v', 'f')).toEqual({
      status: 'rejected', phase: 'compile', vertex: { compiled: false, log: 'vertex error' },
      fragment: { compiled: false, log: 'fragment error' }, linkLog: null,
    });
    expect(events).toEqual(['create-1', 'create-2', 'delete-fragment', 'delete-vertex']);
  });
  it('distinguishes link rejection from successful stage compilation', () => {
    const { gl, events } = context({ badLink: true });
    expect(inspectGlslProgram(gl, 'v', 'f')).toMatchObject({
      status: 'rejected', phase: 'link', vertex: { compiled: true }, fragment: { compiled: true }, linkLog: 'varying mismatch',
    });
    expect(events.slice(-3)).toEqual(['delete-program', 'delete-fragment', 'delete-vertex']);
  });
  it('does not turn allocation failure, lost context or exceptions into compilation success', () => {
    const partial = context({ allocationFailure: true });
    expect(inspectGlslProgram(partial.gl, 'v', 'f').status).toBe('unavailable');
    expect(partial.events).toEqual(['create-1', 'create-2', 'delete-vertex']);
    const noProgram = context({ programFailure: true });
    expect(inspectGlslProgram(noProgram.gl, 'v', 'f').status).toBe('unavailable');
    expect(noProgram.events.slice(-2)).toEqual(['delete-fragment', 'delete-vertex']);
    const lost = context({ lost: true });
    expect(inspectGlslProgram(lost.gl, 'v', 'f').status).toBe('unavailable');
    expect(lost.events).toEqual([]);
    const during = context({ loseOnLink: true });
    expect(inspectGlslProgram(during.gl, 'v', 'f').status).toBe('unavailable');
    expect(during.events.slice(-3)).toEqual(['delete-program', 'delete-fragment', 'delete-vertex']);
    const thrown = context({ throwOnCompile: true });
    expect(() => inspectGlslProgram(thrown.gl, 'v', 'f')).toThrow('driver exception');
    expect(thrown.events.slice(-2)).toEqual(['delete-fragment', 'delete-vertex']);
  });
});
