import { Group, Mesh, MeshStandardMaterial, SphereGeometry, Texture } from 'three';
import { expect, test } from 'vitest';
import { FISH_SURFACE, tuneFishSurface } from '../src/rendering/fish-surface';
import { read } from './model-files.mjs';

function material(name: string) {
  return new MeshStandardMaterial({
    name, map: new Texture(), normalMap: new Texture(),
    roughnessMap: new Texture(), metalnessMap: new Texture(), aoMap: new Texture(),
    roughness: 0.8, metalness: 0.45, envMapIntensity: 1.1,
  });
}

test('the approved fish GLB has the authored skin, fin and eye material roles', () => {
  const bytes = read('arctic-fish.glb');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)));
  const skin = json.materials.find((m: { name: string }) => m.name === 'fish-skin');
  const fin = json.materials.find((m: { name: string }) => m.name === 'fish-fin');
  expect(skin?.pbrMetallicRoughness.baseColorTexture).toBeDefined();
  expect(skin?.pbrMetallicRoughness.metallicRoughnessTexture).toBeDefined();
  expect(skin?.normalTexture).toBeDefined();
  expect(fin?.pbrMetallicRoughness.baseColorTexture).toBeDefined();
  expect(fin?.normalTexture).toBeDefined();
  expect(json.materials.some((m: { name: string }) => m.name === 'fish-eye')).toBe(true);
});

test('wet skin and fin respond differently while preserving authored maps and colour', () => {
  const skin = material('fish-skin'), fin = material('fish-fin'), eye = material('fish-eye');
  const maps = [skin.map, skin.normalMap, skin.roughnessMap, skin.metalnessMap, skin.aoMap];
  const color = skin.color.clone(), geometry = new SphereGeometry();
  const model = new Group().add(new Mesh(geometry, [skin, fin, eye]), new Mesh(geometry, skin));
  expect(tuneFishSurface(model)).toBe(2);
  expect(skin.roughness).toBeCloseTo(0.8 * FISH_SURFACE.skin.roughness);
  expect(fin.roughness).toBeCloseTo(0.8 * FISH_SURFACE.fin.roughness);
  expect(skin.roughness).toBeLessThan(fin.roughness);
  expect(skin.envMapIntensity).toBeCloseTo(1.1 * FISH_SURFACE.skin.environment);
  expect(skin.normalScale.x).toBeCloseTo(FISH_SURFACE.skin.normal);
  expect(skin.normalScale.y).toBeCloseTo(FISH_SURFACE.skin.normal);
  expect(skin.metalness).toBe(0.45);
  expect(skin.color.equals(color)).toBe(true);
  [skin.map, skin.normalMap, skin.roughnessMap, skin.metalnessMap, skin.aoMap]
    .forEach((map, i) => expect(map).toBe(maps[i]));
  expect(skin.emissive.getHex()).toBe(0);
  expect(eye.roughness).toBe(0.8);
  expect(eye.envMapIntensity).toBe(1.1);
  const roughness = skin.roughness;
  expect(tuneFishSurface(model.clone())).toBe(0);
  expect(skin.roughness).toBe(roughness);
});

test('unknown, untextured or incomplete materials are not modified', () => {
  const unknown = material('other'), incomplete = material('fish-skin');
  incomplete.metalnessMap = null;
  const untextured = new MeshStandardMaterial({ name: 'fish-fin' });
  const geometry = new SphereGeometry();
  const model = new Group().add(new Mesh(geometry, [unknown, incomplete, untextured]));
  expect(tuneFishSurface(model)).toBe(0);
  expect(unknown.roughness).toBe(0.8);
  expect(incomplete.roughness).toBe(0.8);
  expect(untextured.roughness).toBe(1);
});
