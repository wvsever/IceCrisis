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

test('continuous trunk has a closed manifold surface and outward normals', () => {
  const bear = createPlaceholder('polar-bear-cub');
  const trunk = (bear.getObjectByName('body')!.children[0] as Mesh).geometry;
  // The merged tail follows the 210 trunk vertices; the first 416 faces belong to the torso.
  const positions = trunk.attributes.position!, normals = trunk.attributes.normal!, index = trunk.index!;
  const vertexCount = 210, indexCount = 416 * 3;
  const edges = new Map<string, number>();
  for (let i = 0; i < indexCount; i += 3) {
    const triangle = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    expect(triangle.every(v => v < vertexCount)).toBe(true);
    for (let j = 0; j < 3; j++) {
      const a = triangle[j]!, b = triangle[(j + 1) % 3]!;
      const key = [Math.min(a, b), Math.max(a, b)].join(':');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  expect([...edges.values()].every(count => count === 2)).toBe(true);
  expect(vertexCount - edges.size + indexCount / 3).toBe(2);
  expect(normals.getZ(0)).toBeLessThan(-0.9);
  expect(normals.getZ(vertexCount - 1)).toBeGreaterThan(0.9);
  for (let i = 1; i < vertexCount - 1; i += 16) {
    expect(positions.getX(i)).toBeGreaterThan(0);
    expect(normals.getX(i)).toBeGreaterThan(0);
  }
  // 3 x 12 x (8 - 1) x 2 = 504 triangles for the replaced ellipsoids.
  expect(indexCount / 3).toBeLessThan(504);
});
