import { Box3, Group, PerspectiveCamera, Scene, Vector3, WebGPUCoordinateSystem } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { expect, it } from 'vitest';
import { openPicture } from '../../picture/picture.ts';
import { cutBetween, MOVERS } from '../../picture/steady.ts';

interface Target { width: number; height: number; samples: number; texture: { name: string } }
/** Stands in for a renderer and notes where each picture goes, and how the camera stood. */
function fake() {
  const log: string[] = [], cameras: number[][] = [], state = { target: null as Target | null, output: null as Target | null };
  const renderer = {
    lighting: { createNode: () => 'usual' }, getRenderTarget: () => state.target, setRenderTarget(t: Target | null) { state.target = t; }, setOutputRenderTarget(t: Target | null) { state.output = t; }, compute() {},
    getDrawingBufferSize: (v: { set(x: number, y: number): void }) => v.set(300, 150),
    render: (_: unknown, camera: PerspectiveCamera) => { const t = state.target ?? state.output; log.push(t ? `${t.texture.name || 'finished'} ${t.width}x${t.height}x${t.samples}` : 'screen'); if (state.output && !state.target) cameras.push(camera.projectionMatrix.elements.slice(8, 10)); },
  };
  return { renderer: renderer as unknown as WebGPURenderer, log, cameras };
}

it('draws a smaller scene with one sample, and the whole screen from it and the one before', () => {
  let share = 0.5; const { renderer, log } = fake(), p = openPicture(renderer, { steady: { share: () => share } }), camera = new PerspectiveCamera();
  expect(log).toEqual(['Scene 150x75x1', 'finished 150x75x0', 'Steady 2 300x150x0', 'screen']); log.length = 0; share = 0.8; p.draw(new Scene(), camera); expect(log).toEqual(['Scene 240x120x1', 'finished 240x120x0', 'Steady 1 300x150x0', 'screen']);
  p.dispose(); p.dispose(); openPicture(renderer, { steady: { share: () => 1 } });
});
it('draws each scene a part of a point further on, and gives the camera back as it was', () => {
  const { renderer, cameras } = fake(), p = openPicture(renderer, { steady: { share: () => 0.5 } }), camera = new PerspectiveCamera(); cameras.length = 0;
  for (let n = 0; n < 5; n++) { p.draw(new Scene(), camera); expect(camera.projectionMatrix.elements.slice(8, 10).map((v) => v + 0)).toEqual([0, 0]); expect(camera.coordinateSystem).toBe(WebGPUCoordinateSystem); }
  expect(new Set(cameras.map(String)).size).toBe(5); for (const [x, y] of cameras) { expect(Math.abs(x!)).toBeLessThanOrEqual(1 / 150); expect(Math.abs(y!)).toBeLessThanOrEqual(1 / 75); }
});
it('refuses more moving things than it follows, and edges beside it', () => {
  const { renderer } = fake(), p = openPicture(renderer, { steady: { share: () => 1 } }), one = { object: new Group(), box: new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)) };
  p.draw(new Scene(), new PerspectiveCamera(), null, { moving: [one] }); expect(() => p.draw(new Scene(), new PerspectiveCamera(), null, { moving: Array.from({ length: MOVERS + 1 }, () => one) })).toThrow(/At most/);
  expect(() => openPicture(fake().renderer, { edges: true, steady: { share: () => 1 } })).toThrow(/edges/);
});
it('begins anew after a jump of the camera, and not while it follows a fast car', () => {
  const at = (x: number, turn = 0, wide = 1.8) => ({ at: new Vector3(x, 0, 0), way: new Vector3(Math.sin(turn), 0, Math.cos(turn)), wide });
  expect(cutBetween(at(0), at(2.5, 0.15))).toBe(false); expect(cutBetween(at(0), at(20))).toBe(true); expect(cutBetween(at(0), at(0, 1))).toBe(true); expect(cutBetween(at(0), at(0, 0, 2.4))).toBe(true);
});
