import { Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, ShaderLib, SphereGeometry, Texture } from 'three';
import { expect, test } from 'vitest';
import { FISH_IRIDESCENCE, FISH_SURFACE, tuneFishSurface } from '../src/rendering/fish-surface';
import { fishWaterLight } from '../src/rendering/moonlit-fish';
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
  const source = material('fish-skin'), fin = material('fish-fin'), eye = material('fish-eye');
  const maps = [source.map, source.normalMap, source.roughnessMap, source.metalnessMap, source.aoMap];
  const color = source.color.clone(), geometry = new SphereGeometry();
  const multi = new Mesh(geometry, [source, fin, eye]), single = new Mesh(geometry, source);
  const model = new Group().add(multi, single);
  expect(tuneFishSurface(model)).toBe(2);
  const skin = single.material;
  expect(skin).toBeInstanceOf(MeshPhysicalMaterial);
  expect(multi.material[0]).toBe(skin);
  expect(multi.material[1]).toBe(fin);
  expect(multi.material[2]).toBe(eye);
  expect(source.roughness).toBe(0.8);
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

test('native iridescence is skin-only, bounded and retains shared texture identity', () => {
  const source = material('fish-skin'), geometry = new SphereGeometry();
  const a = new Mesh(geometry, source), b = new Mesh(geometry, source);
  expect(tuneFishSurface(a)).toBe(1);
  expect(tuneFishSurface(b)).toBe(0);
  expect(a.material).toBe(b.material);
  expect(a.material).toBeInstanceOf(MeshPhysicalMaterial);
  const skin = a.material as MeshPhysicalMaterial;
  expect(skin.defines).toHaveProperty('PHYSICAL');
  expect(skin.iridescence).toBe(FISH_IRIDESCENCE.strength);
  expect(skin.iridescence).toBeGreaterThan(0);
  expect(skin.iridescence).toBeLessThan(0.25);
  expect(skin.iridescenceIOR).toBe(FISH_IRIDESCENCE.ior);
  expect(skin.iridescenceThicknessMinimum).toBe(FISH_IRIDESCENCE.thicknessNm);
  expect(skin.iridescenceThicknessMaximum).toBe(FISH_IRIDESCENCE.thicknessNm);
  expect(skin.iridescenceMap).toBeNull();
  expect(skin.iridescenceThicknessMap).toBeNull();
  expect(skin.transmission).toBe(0);
  expect(skin.clearcoat).toBe(0);
  expect(skin.map).toBe(source.map);
  expect(skin.normalMap).toBe(source.normalMap);
  expect(skin.roughnessMap).toBe(source.roughnessMap);
  expect(skin.metalnessMap).toBe(source.metalnessMap);
  // Existing legacy underwater shading still attaches to the promoted skin.
  fishWaterLight([a, b], []);
  type Shader = Parameters<MeshStandardMaterial['onBeforeCompile']>[0];
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader: ShaderLib.physical.fragmentShader } as unknown as Shader;
  skin.onBeforeCompile(shader, null as never);
  expect(shader.fragmentShader).toContain('float fishDepth =');
  expect(skin.iridescence).toBe(FISH_IRIDESCENCE.strength);
});

test('authored physical extensions and translucent surfaces are not replaced', () => {
  const physical = new MeshPhysicalMaterial({ name: 'fish-skin', map: new Texture(), normalMap: new Texture(),
    roughnessMap: new Texture(), metalnessMap: new Texture(), iridescence: 0.4, clearcoat: 0.3 });
  const transparent = material('fish-skin');
  transparent.transparent = true;
  const geometry = new SphereGeometry(), a = new Mesh(geometry, physical), b = new Mesh(geometry, transparent);
  expect(tuneFishSurface(new Group().add(a, b))).toBe(2);
  expect(a.material).toBe(physical);
  expect(physical.iridescence).toBe(0.4);
  expect(physical.clearcoat).toBe(0.3);
  expect(b.material).toBe(transparent);
  expect(b.material).not.toBeInstanceOf(MeshPhysicalMaterial);
});
