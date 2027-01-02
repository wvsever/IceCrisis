import { BoxGeometry, MeshBasicMaterial, PerspectiveCamera } from 'three';
import { expect, it } from 'vitest';
import { PartsInOne } from '../../gpu/parts-in-one.ts';
import { drawRuns } from '../../gpu/three-internals.ts';

it('draws the parts that the camera sees, and nothing else', () => {
  const backend = { _draw: (..._a: unknown[]) => {} }, renderer = { backend } as never, shapes = [[50, 0], [-50, 0], [60, 5]].map(([x, z]) => new BoxGeometry(2, 2, 2).translate(x!, 0, z!)), m = new MeshBasicMaterial(); expect(PartsInOne.of(renderer, shapes, m)).toBeNull(); drawRuns(renderer);
  const one = PartsInOne.of(renderer, shapes, m)!, camera = new PerspectiveCamera(60, 1, 0.1, 500), said: number[][] = [], draw = () => { said.length = 0; backend._draw({ object: one.mesh }, { update() {} }, 0, 0, 0, 0, {}, { drawIndexed: (...a: number[]) => { said.push(a); } }); return said; };
  expect(draw()).toHaveLength(3); camera.lookAt(1, 0, 0); one.choose(camera); expect(draw()).toEqual([[36, 1, 0, 0, 0], [36, 1, 72, 0, 0]]); expect(one.mesh.visible).toBe(true);
  camera.lookAt(-1, 0, 0); one.choose(camera); expect(draw()).toEqual([[36, 1, 36, 0, 0]]); camera.lookAt(0, 0, 1); one.choose(camera); expect(one.mesh.visible).toBe(false);
  expect(PartsInOne.of(renderer, shapes.slice(1, 2), m)).toBeNull();
});
