import { MeshBasicMaterial, Texture } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { expect, test } from 'vitest';
import { AURORA, DAYLIGHT } from '../src/rendering/light';
import { createPanorama } from '../src/rendering/panorama';
import { createPanoramaNodeMaterial } from '../src/rendering/panorama-node';
import { createSlushNodeMaterial } from '../src/rendering/slush-node';

test.each([DAYLIGHT, AURORA])('panorama %s preserves the painted texture and all compositing state', light => {
  const land = createPanorama({ seed: 145, calm: 0, glaciers: [{ bearing: 0, half: 0.8 }], headlands: [] }, 256, light);
  const source = land.material, node = createPanoramaNodeMaterial(source);
  const map = source.map!;
  expect(node).toBeInstanceOf(MeshBasicNodeMaterial);
  expect(node.map).toBe(map);
  expect(node.color.toArray()).toEqual(source.color.toArray());
  for (const key of ['transparent', 'opacity', 'side', 'depthWrite', 'depthTest', 'fog', 'toneMapped', 'forceSinglePass'] as const) {
    expect(node[key]).toBe(source[key]);
  }
  let textures = 0;
  map.addEventListener('dispose', () => textures++);
  source.dispose(); node.dispose();
  expect(textures).toBe(0);
  map.dispose(); land.geometry.dispose();
  expect(textures).toBe(1);
});

test('rejects incompatible panorama material before conversion', () => {
  const source = new MeshBasicMaterial();
  expect(() => createPanoramaNodeMaterial(source)).toThrow('Invalid painted panorama material contract');
  source.dispose();
});

test.each([DAYLIGHT, AURORA])('near-iceberg slush %s is an independent transparent node graph', light => {
  const a = createSlushNodeMaterial(light), b = createSlushNodeMaterial(light);
  expect(a.material).not.toBe(b.material);
  expect(a.material.transparent).toBe(true);
  expect(a.material.depthWrite).toBe(false);
  expect(a.material.fog).toBe(false);
  expect(a.material.colorNode).toBeTruthy();
  expect(a.material.opacityNode).toBeTruthy();
  expect(Object.values(a.material).some(value => value instanceof Texture)).toBe(false);
  a.setTime(12); a.setTime(0);
  a.material.dispose(); b.material.dispose();
});
