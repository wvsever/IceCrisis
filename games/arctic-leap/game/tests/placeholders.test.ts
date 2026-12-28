import { Box3, Mesh, MeshStandardMaterial } from 'three';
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
  expect(size.max.z).toBeCloseTo(0.655, 2);
  const iceberg = new Box3().setFromObject(createPlaceholder('iceberg'));
  expect(iceberg.max.y).toBeCloseTo(13.6, 0);
  expect(iceberg.min.x).toBeLessThan(-12);
});

test('bear proxy preserves articulated groups, smooth materials and texture-free geometry', () => {
  const bear = createPlaceholder('polar-bear-cub');
  expect(bear.animations).toHaveLength(0);
  for (const name of ['body', 'head', 'FL', 'FR', 'HL', 'HR']) expect(bear.getObjectByName(name)).toBeDefined();
  let triangles = 0, vertices = 0, colourBytes = 0;
  bear.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry, material = object.material as MeshStandardMaterial;
    expect(material.flatShading).toBe(false);
    expect(material.map).toBeNull();
    expect(material.normalMap).toBeNull();
    expect(geometry.index).not.toBeNull();
    expect(geometry.attributes.normal!.count).toBe(geometry.attributes.position!.count);
    triangles += geometry.index!.count / 3;
    vertices += geometry.attributes.position!.count;
    if (material.vertexColors) {
      expect(geometry.attributes.color!.count).toBe(geometry.attributes.position!.count);
      expect(Array.from(geometry.attributes.color!.array as Float32Array).every((v) => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true);
      colourBytes += geometry.attributes.color!.array.byteLength;
    }
  });
  const bounds = new Box3().setFromObject(bear);
  expect(bounds.min.z).toBeGreaterThan(-0.50);
  expect(bounds.min.z).toBeLessThan(-0.47);
  expect(bounds.max.x).toBeCloseTo(0.213, 2);
  console.log('bear proxy geometry:', JSON.stringify({ triangles, vertices, colourBytes, textureBytes: 0, meshes: meshes('polar-bear-cub') }));
});
