import { Bone, BufferAttribute, DoubleSide, MeshStandardMaterial, Object3D, Skeleton, SkinnedMesh, SphereGeometry, Texture, type Material } from 'three';
import type { NodeMaterial } from 'three/webgpu';
import { expect, test } from 'vitest';
import { Fur } from '../src/rendering/fur';
import { refineBearAnatomyMaterials } from '../src/rendering/bear-anatomy-materials';
import { levelPlace, nodeHair, strandAtlas } from '../../../../arctic-engine/creatures/fur-node.ts';
import { STRAND_TEXELS, strandField } from '../../../../arctic-engine/creatures/strands.ts';
import { dryCoat } from '../../../../arctic-engine/creatures/fur-weather.ts';

const WIDE = 196, HIGH = 130;

test('the hair picture holds every version of the cube, each with an edge that repeats its other side', () => {
  const field = strandField(), atlas = strandAtlas(field), texel = (level: number, x: number, y: number, z: number, c: number) => {
    const [left, low] = levelPlace(level);
    return atlas[(((z + 1) * HIGH + low + y + 1) * WIDE + left + x + 1) * 4 + c]!;
  };
  expect(atlas).toHaveLength(WIDE * HIGH * HIGH * 4);
  const places = [0, 1, 2, 3, 4].map((level) => ({ size: STRAND_TEXELS >> level, at: levelPlace(level) }));
  for (const [level, { size, at: [x, y] }] of places.entries()) {
    expect(x + size + 2).toBeLessThanOrEqual(WIDE);
    expect(y + size + 2).toBeLessThanOrEqual(HIGH);
    if (level > 1) expect(y).toBe(places[level - 1]!.at[1] + places[level - 1]!.size + 2);
    for (const i of [0, 3, size - 1]) for (let c = 0; c < 4; c++) {
      expect(texel(level, -1, i, 2, c)).toBe(texel(level, size - 1, i, 2, c));
      expect(texel(level, i, size, 2, c)).toBe(texel(level, i, 0, 2, c));
      expect(texel(level, i, 1, -1, c)).toBe(texel(level, i, 1, size - 1, c));
    }
  }
  expect(texel(0, 5, 6, 7, 2)).toBe(field[((7 * STRAND_TEXELS + 6) * STRAND_TEXELS + 5) * 4 + 2]);
  // Every smaller version is the mean of the one before.
  for (let level = 1; level < 5; level++) for (let c = 0; c < 4; c++) {
    let sum = 0;
    for (let n = 0; n < 8; n++) sum += texel(level - 1, 4 + (n & 1), 2 + ((n >> 1) & 1), 6 + (n >> 2), c);
    expect(Math.abs(texel(level, 2, 1, 3, c) - sum / 8)).toBeLessThanOrEqual(0.5);
  }
});

test('the coat grows with node materials, takes the weather without new shaders and is released', () => {
  const geometry = new SphereGeometry(0.3, 24, 12), count = geometry.attributes.position!.count, weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[i * 4] = 1;
  geometry.setAttribute('uv1', new BufferAttribute(new Float32Array(count * 2).fill(0.01), 2)).setAttribute('uv2', new BufferAttribute(new Float32Array(count * 2).fill(0.01), 2));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * 4), 4)).setAttribute('skinWeight', new BufferAttribute(weights, 4));
  const map = new Texture(), source = new MeshStandardMaterial({ name: 'bear-coat', metalness: 1, metalnessMap: map, roughness: 0.27, roughnessMap: map, aoMap: map });
  const model = new Object3D(), bone = new Bone(), skin = new SkinnedMesh(geometry, source);
  model.add(bone, skin);
  model.updateMatrixWorld(true);
  skin.bind(new Skeleton([bone]));
  refineBearAnatomyMaterials([model]);
  const hair = nodeHair(), fur = Fur.grow(model, { layers: 8, mirror: 2, triangles: 4000 }, null, () => hair)!;
  const main = fur.shell.material as NodeMaterial, body = skin.material as unknown as NodeMaterial;
  expect([main.isNodeMaterial, body.isNodeMaterial, main.alphaToCoverage, body.alphaToCoverage]).toEqual([true, true, true, false]);
  expect((skin.material as MeshStandardMaterial).roughness).toBe(0.27);
  expect((skin.material as MeshStandardMaterial).roughnessMap).toBe(map);
  expect((fur.shell.material as MeshStandardMaterial).roughness).toBe(1);
  for (const material of [skin.material, fur.shell.material] as MeshStandardMaterial[]) {
    expect(material.metalness).toBe(0);
    expect(material.metalnessMap).toBe(map);
    expect(material.roughnessMap).toBe(map);
    expect(material.aoMap).toBe(map);
  }
  expect(body.castShadowPositionNode).not.toBeNull();
  expect(body.shadowSide).toBe(DoubleSide);
  fur.use('mirror');
  expect(fur.shell.geometry.instanceCount).toBe(2);
  // Its mirror image is drawn without soft edges.
  expect(fur.shell.material).not.toBe(main);
  expect(fur.shell.material.alphaToCoverage).toBe(false);
  expect((fur.shell.material as MeshStandardMaterial).metalness).toBe(0);
  fur.use('main');
  expect([fur.shell.material, fur.shell.geometry.instanceCount]).toEqual([main, 8]);
  const { version } = main;
  fur.weather({ ...dryCoat(), wet: 1, line: 0.4, snow: 0.2, coatSnow: 0.3 });
  fur.lit(0.5);
  fur.float((x) => 0.1 * x, 2, 3, 0);
  expect(['uWet', 'uWetLine', 'uSnow', 'uCoatSnow', 'uBounce', 'uLayers'].map((name) => hair.uniforms[name]!.value)).toEqual([1, 0.4, 0.2, 0.3, 0.5, 8]);
  expect(hair.uniforms.uSea.value.y).toBeCloseTo(0.1);
  expect(main.version).toBe(version);
  const released: unknown[] = [];
  for (const thing of [hair.strands, main as Material, body as Material]) thing.addEventListener('dispose', () => released.push(thing));
  fur.dispose();
  expect(released).toHaveLength(3);
  fur.shell.geometry.dispose(); geometry.dispose(); source.dispose(); map.dispose(); skin.skeleton.dispose();
});
