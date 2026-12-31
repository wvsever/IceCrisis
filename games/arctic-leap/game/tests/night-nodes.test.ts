import { Color, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry, Vector2, Vector4, type Material } from 'three';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { expect, test } from 'vitest';
import { airNodeMaterial } from '../src/rendering/effects/air-node';
import { foamNodeMaterial } from '../src/rendering/effects/foam-node';
import { printNodeMaterial } from '../src/rendering/effects/print-node';
import { snowfallNodeMaterial } from '../src/rendering/effects/snowfall-node';
import { spriteTexture } from '../src/rendering/effects/texture';
import { moonlitFishNodes } from '../src/rendering/fish-node';
import { AURORA, DAYLIGHT, dimmed, LIGHTS, markShare, skyShade, speckLight, underSky, type LightProfile } from '../src/rendering/light';
import { airAt } from '../src/rendering/film';
import { Ocean } from '../src/rendering/ocean';
import { OCEAN, waterLight } from '../src/rendering/ocean-palette';
import { QUALITY } from '../src/rendering/quality';
import { DAYLIGHT_EXTINCTION } from '../src/rendering/shaders/atmosphere';
import { createSlushNodeMaterial } from '../src/rendering/slush-node';
import { defaultCourse } from './helpers';

/** The colours written into a graph, as text. */
function colours(root: unknown) {
  const found = new Set<string>();
  (root as { traverse(visit: (node: { value?: unknown; nodes?: { value?: unknown }[] }) => void): void }).traverse((node) => {
    const parts = node.nodes?.map((n) => n.value), { value } = node as { value?: { x?: number; y?: number; z?: number } };
    if (parts?.length === 3 && parts.every((n) => typeof n === 'number')) found.add((parts as number[]).map((n) => n.toFixed(4)).join());
    else if (value && typeof value === 'object' && typeof value.z === 'number') found.add([value.x!, value.y!, value.z].map((n) => n.toFixed(4)).join());
  });
  return found;
}
const text = (c: readonly number[]) => c.map((n) => n.toFixed(4)).join();
const uniforms = { uTime: { value: 0 }, uWaterOrigin: { value: new Vector2() }, uPixels: { value: 720 }, uSprites: { value: spriteTexture(16) } };
const flat = (point: Node<'vec2'>) => point.x.mul(0);

const UNLIT: Record<string, { make(light: LightProfile): { material: Material }; own: readonly (readonly [number, number, number])[]; speck?: boolean }> = {
  foam: { make: (light) => foamNodeMaterial(uniforms, flat, light), own: [] },
  prints: { make: (light) => printNodeMaterial(uniforms, [new Vector4(0, 0, 1, 0)], light), own: [[0.26, 0.43, 0.70]], speck: true },
  air: { make: (light) => airNodeMaterial(uniforms, flat, light), own: [[0.42, 0.60, 0.86], [0.62, 0.80, 1.02]], speck: true },
  snowfall: { make: (light) => snowfallNodeMaterial(uniforms, light), own: [], speck: true },
};
test.each(Object.entries(UNLIT))('%s glows by night in no colour of the day', (_, { make, own, speck }) => {
  for (const light of [DAYLIGHT, AURORA]) {
    const { material } = make(light), found = colours((material as unknown as { colorNode: unknown }).colorNode);
    for (const c of own) {
      expect(found).toContain(text(underSky(light, ...c)));
      if (light.night) expect(found).not.toContain(text(c));
    }
    if (speck) expect(found).toContain(text(speckLight(light)));
    material.dispose();
  }
});

test('foam takes the light of the water around it, and glows by night in no colour of the day', () => {
  for (const light of [DAYLIGHT, AURORA]) {
    const { material } = UNLIT.foam!.make(light), found = colours((material as unknown as { colorNode: unknown }).colorNode);
    const own = (at: LightProfile) => { const [r, g, b] = waterLight(at).foam; return text([r, g, b]); };
    expect(found).toContain(own(light));
    if (light.night) expect(found).not.toContain(own(DAYLIGHT));
    material.dispose();
  }
});

test('only the night dims what was chosen by daylight, the same for both renderers', () => {
  expect(underSky(DAYLIGHT, 0.1, 0.2, 0.3)).toEqual([0.1, 0.2, 0.3]);
  const share = /vec3\(([\d., ]+)\)/.exec(dimmed(AURORA))![1]!.split(', ').map(Number);
  underSky(AURORA, 1, 1, 1).forEach((v, i) => expect(v).toBeCloseTo(share[i]!, 4));
  const { r } = AURORA.sun.color;
  expect(speckLight(AURORA)[0]).toBeCloseTo(r * 0.5 + 0.20 * share[0]!, 5);
  expect(createSlushNodeMaterial(AURORA).material.colorNode).toBeTruthy();
});

test('marks are as bright in every light although the film of the night is exposed longer', () => {
  for (const light of Object.values(LIGHTS)) expect(markShare(light) * light.exposure).toBeCloseTo(DAYLIGHT.exposure, 12);
  expect(markShare(DAYLIGHT)).toBe(1);
  expect(markShare(AURORA)).toBeLessThan(0.5);
});

test('the WebGL sea and air are written with the numbers that the nodes use', () => {
  const ocean = new Ocean(defaultCourse(), QUALITY.low, DAYLIGHT), source = ocean.mesh.material.fragmentShader;
  for (const c of Object.values(OCEAN)) expect(source).toContain(`vec3(${c.map((n) => n.toFixed(3)).join(', ')})`);
  ocean.dispose();
  expect(airAt('d')).toBe('1.0 - exp(-pow(d / 430.0, 1.35))');
  expect(DAYLIGHT_EXTINCTION).toEqual({ distance: 430, exponent: 1.35 });
});

test('fish get a material of the night that keeps what the loader made, once for all that share it', () => {
  const skin = new MeshPhysicalMaterial({ color: 0x336699, roughness: 0.3, iridescence: 0.16 }), fin = new MeshStandardMaterial({ color: new Color(0.2, 0.3, 0.4) });
  const geometry = new SphereGeometry(), fish = [0, 1].map(() => new Group().add(new Mesh(geometry, skin), new Mesh(geometry, [fin])));
  moonlitFishNodes(fish, [new Vector4(), new Vector4()], 0.24);
  const [a, b] = fish.map((f) => f.children.map((o) => (o as Mesh).material));
  expect(a![0]).toBe(b![0]);
  expect((a![1] as Material[])[0]).toBe((b![1] as Material[])[0]);
  const wet = a![0] as MeshPhysicalNodeMaterial;
  expect(wet).toBeInstanceOf(MeshPhysicalNodeMaterial);
  expect((a![1] as Material[])[0]).toBeInstanceOf(MeshStandardNodeMaterial);
  expect([wet.color.getHex(), wet.roughness, wet.iridescence, wet.type]).toEqual([0x336699, 0.3, 0.16, 'MeshPhysicalNodeMaterial']);
  expect(wet.emissiveNode).toBeTruthy();
  expect((skin as { emissiveNode?: unknown }).emissiveNode).toBeUndefined();
});

test('spray and flakes under thick cloud take the grey of the clouds, not the blue of a clear sky', () => {
  const [r, , b] = skyShade(LIGHTS.overcast);
  expect(b / r).toBeLessThan(1.4);
  expect(skyShade(DAYLIGHT)).toEqual([0.20, 0.28, 0.38]);
});
