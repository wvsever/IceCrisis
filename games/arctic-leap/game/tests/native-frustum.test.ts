import { Frustum, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { packCullPlanes, packCullSpheres } from '../src/rendering/native-frustum';

test('sphere packing preserves source order, pads empty workload and rejects invalid input', () => {
  const bounds = [new Sphere(new Vector3(1, -2, 3), 4), new Sphere(new Vector3(-5, 6, 7), 0)];
  expect(Array.from(packCullSpheres(bounds))).toEqual([1, -2, 3, 4, -5, 6, 7, 0]);
  expect(Array.from(packCullSpheres([]))).toEqual([0, 0, 0, 0]);
  for (const bad of [new Sphere(new Vector3(Infinity, 0, 0), 1),
    new Sphere(new Vector3(), -1), new Sphere(new Vector3(1e8, 0, 0), 1)])
    expect(() => packCullSpheres([bad])).toThrow(RangeError);
});

test('frustum packing copies normalized plane coefficients into reusable storage', () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 600);
  const frustum = new Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  const scratch = new Float32Array(24);
  expect(packCullPlanes(frustum, scratch)).toBe(scratch);
  expect(Array.from(scratch)).toEqual(frustum.planes.flatMap(p =>
    [...p.normal.toArray(), p.constant].map(Math.fround)));
  frustum.planes[0]!.constant = NaN;
  expect(() => packCullPlanes(frustum, scratch)).toThrow(RangeError);
  frustum.planes[0]!.constant = 1;
  frustum.planes[0]!.normal.set(0, 0, 0);
  expect(() => packCullPlanes(frustum, scratch)).toThrow(RangeError);
  expect(() => packCullPlanes(frustum, new Float32Array(4))).toThrow(RangeError);
});
