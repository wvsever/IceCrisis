import { MeshStandardNodeMaterial } from 'three/webgpu';
import { expect, test } from 'vitest';
import { brashResources } from '../src/rendering/brash-ice';
import { brashNodeResources } from '../src/rendering/brash-node';
import { SpatialBrash } from '../src/rendering/brash-spatial';
import { type IcePiece } from '../src/world/decoration';

const piece = (x: number): IcePiece => ({
  x, z: -12, shape: 0, phase: 0, size: 0.4, height: 0.1, yaw: 0.2,
  tilt: 0.1, tiltTowards: 1, sway: 0.3, rate: 0.2, tone: 0.5,
});

test.each([0, 1, 2, 3])('node family %i preserves the exact existing geometry and colour attributes', variant => {
  const legacy = brashResources(variant), node = brashNodeResources(variant);
  expect(node.material).toBeInstanceOf(MeshStandardNodeMaterial);
  const material = node.material as MeshStandardNodeMaterial;
  expect(material.vertexColors).toBe(true);
  expect(material.flatShading).toBe(variant % 2 === 0);
  expect(material.colorNode).toBeTruthy();
  expect(material.roughnessNode).toBeTruthy();
  expect(Array.from(node.geometry.index!.array)).toEqual(Array.from(legacy.geometry.index!.array));
  for (const name of ['position', 'normal', 'color']) {
    expect(Array.from(node.geometry.getAttribute(name).array)).toEqual(Array.from(legacy.geometry.getAttribute(name).array));
  }
  for (const resource of [legacy, node]) { resource.geometry.dispose(); resource.material.dispose(); }
});

test('one node family resource is shared across cells and reports actual CPU buffer bytes', () => {
  const pieces = [piece(-100), piece(0), piece(100)];
  const spatial = new SpatialBrash(pieces, 16, brashNodeResources);
  const legacy = new SpatialBrash(pieces, 16);
  expect(new Set(spatial.meshes.map(m => m.material)).size).toBe(1);
  expect(spatial.meshes.every(m => m.material instanceof MeshStandardNodeMaterial)).toBe(true);
  const g = spatial.meshes[0]!.geometry;
  const geometry = g.index!.array.byteLength + Object.values(g.attributes).reduce((sum, a) => sum + a.array.byteLength, 0);
  const instances = pieces.length * (16 + 3) * Float32Array.BYTES_PER_ELEMENT;
  expect(spatial.bufferBytes()).toEqual({ geometry, instances, total: geometry + instances });
  expect(spatial.bufferBytes()).toEqual(legacy.bufferBytes());
  spatial.dispose(); legacy.dispose();
  expect(spatial.bufferBytes()).toEqual({ geometry: 0, instances: 0, total: 0 });
});
