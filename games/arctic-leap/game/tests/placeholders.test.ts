import { Box3, Mesh } from 'three';
import { expect, test } from 'vitest';
import { createPlaceholder } from '../src/assets/placeholders';

const meshes = (id: Parameters<typeof createPlaceholder>[0]) => {
  let count = 0;
  createPlaceholder(id).traverse((o) => { if (o instanceof Mesh) count++; });
  return count;
};

test('temporary shapes use one mesh per moving part and paint', () => {
  // Body, four legs, and a head with dark eyes and nose.
  expect(meshes('polar-bear-cub')).toBe(7);
  expect(meshes('arctic-fish')).toBe(2);
  expect(meshes('iceberg')).toBe(1);
});

test('joining keeps every part in its place', () => {
  const bear = createPlaceholder('polar-bear-cub'), size = new Box3().setFromObject(bear);
  expect(size.min.y).toBeCloseTo(0, 2);
  expect(size.max.y).toBeCloseTo(0.775, 2);
  expect(size.max.z).toBeCloseTo(0.698, 2);
  const iceberg = new Box3().setFromObject(createPlaceholder('iceberg'));
  expect(iceberg.max.y).toBeCloseTo(13.6, 0);
  expect(iceberg.min.x).toBeLessThan(-12);
});
