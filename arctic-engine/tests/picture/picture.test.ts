import { PerspectiveCamera, Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { expect, it } from 'vitest';
import { passOf } from '../../picture/film.ts';
import { drawScene, openPicture, partsWithout, pictureOf } from '../../picture/picture.ts';

/** Stands in for a renderer and writes down what reaches it. */
function fake() {
  const log: string[] = [], state = { target: null as object | null, output: null as object | null };
  const renderer = {
    lighting: { createNode: () => 'usual' }, getRenderTarget: () => state.target, setRenderTarget(t: object | null) { state.target = t; }, setOutputRenderTarget(t: object | null) { state.output = t; },
    getDrawingBufferSize: (v: { set(x: number, y: number): void }) => v.set(64, 32), render: () => { log.push(state.output || state.target ? 'scene' : 'screen'); }, compute: (nodes: { id?: string }) => { log.push(`compute ${nodes.id}`); },
  };
  return { renderer: renderer as unknown as WebGPURenderer, log, state };
}
const scene = new Scene(), camera = new PerspectiveCamera();

it('draws the scene, its steps and the screen, in one compute pass or with each part apart', () => {
  const one = fake(), many = fake(); openPicture(one.renderer); expect(one.log).toEqual(['scene', 'compute Picture', 'screen']);
  openPicture(many.renderer, { apart: true }); expect(many.log).toEqual(['scene', 'compute Contact', 'compute Glare', 'screen']);
});
it('refuses a scene for the screen that goes past it, and takes one for a target', () => {
  const { renderer, state, log } = fake(); openPicture(renderer); log.length = 0;
  expect(() => renderer.render(scene, camera)).toThrow(/last pass/); expect(log).toEqual([]);
  state.target = {}; renderer.render(scene, camera); expect(log).toEqual(['scene']);
  state.target = null; drawScene(renderer, scene, camera); expect(log.at(-1)).toBe('screen');
});
it('belongs to one renderer, and leaves it as it was', () => {
  const a = fake(), b = fake(), render = a.renderer.render, p = openPicture(a.renderer, { parts: partsWithout((x) => x === 'glare') });
  expect(pictureOf(a.renderer)).toBe(p); expect(passOf(b.renderer)).toBeNull(); expect(() => openPicture(a.renderer)).toThrow(/already/);
  p.dispose(); p.dispose(); expect(passOf(a.renderer)).toBeNull(); expect(a.renderer.render).toBe(render); expect(a.state.output).toBeNull(); expect(() => p.draw(scene, camera)).toThrow(/closed/);
  a.log.length = 0; drawScene(a.renderer, scene, camera); expect(a.log).toEqual(['screen']); openPicture(a.renderer);
});
it('has no rays without the air of a game', () => {
  expect(openPicture(fake().renderer).parts).toEqual({ contact: true, rays: false, glare: true, grade: true });
  expect(partsWithout(() => false).rays).toBe(true);
});
it('adds the air, the eye, a film and edges only for a game that asks for them', () => {
  const { renderer, log } = fake(), drawn: string[] = [], light = { x: 1 } as never;
  const p = openPicture(renderer, { apart: true, light: 'linear', shine: () => light, eye: { usual: 0.72, most: 1.6, quick: 1 }, film: (c) => c, edges: true });
  expect(p.parts.contact).toBe(false); expect(passOf(renderer)).toBeNull(); expect(log).toEqual(['scene', 'compute Glare', 'compute Air', 'compute Eye', 'scene', 'screen']);
  log.length = 0; p.draw(scene, camera, null, { render: () => { drawn.push('mine'); } }); expect(drawn).toEqual(['mine']); expect(log.at(-1)).toBe('screen');
  p.dispose(); openPicture(renderer);
});
