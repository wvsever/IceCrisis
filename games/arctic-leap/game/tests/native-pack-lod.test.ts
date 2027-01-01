import { expect, test } from 'vitest';
import { packLodEye } from '../src/rendering/native-pack-lod';

test('pack LOD camera uniform is bounded and reuses caller storage', () => {
  const scratch = new Float32Array(4);
  expect(packLodEye({ x: 2, y: -3, z: 4 }, scratch)).toBe(scratch);
  expect([...scratch]).toEqual([2, -3, 4, 0]);
  expect([...packLodEye({ x: -1e7, y: 0, z: 1e7 })]).toEqual([-1e7, 0, 1e7, 0]);
  for (const x of [NaN, Infinity, -Infinity, 1e7 + 1])
    expect(() => packLodEye({ x, y: 0, z: 0 })).toThrow(RangeError);
  expect(() => packLodEye({ x: 0, y: 0, z: 0 }, new Float32Array(3))).toThrow(RangeError);
});
