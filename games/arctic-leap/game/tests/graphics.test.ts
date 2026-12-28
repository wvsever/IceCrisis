import { describe, expect, it } from 'vitest';
import { renderPasses } from '../src/rendering/graphics';
import { classifyBackend } from '../src/rendering/webgpu-probe';

describe('graphics foundation', () => {
  it('distinguishes actual WebGPU initialization from fallback', () => {
    expect(classifyBackend({ isWebGPUBackend: true })).toEqual({ status: 'webgpu-initialized' });
    expect(classifyBackend({ isWebGLBackend: true })).toEqual({ status: 'fallback' });
    expect(classifyBackend(null)).toEqual({ status: 'fallback' });
    expect(classifyBackend({ isWebGPUBackend: false })).toEqual({ status: 'fallback' });
  });
  it('preserves mirror and main ordering', () => {
    const order: string[] = [];
    renderPasses(() => order.push('mirror'), () => order.push('main'));
    expect(order).toEqual(['mirror', 'main']);
  });
  it('does not render a main pass after a failed mirror', () => {
    let main = false;
    expect(() => renderPasses(() => { throw new Error('mirror'); }, () => { main = true; })).toThrow('mirror');
    expect(main).toBe(false);
  });
});
