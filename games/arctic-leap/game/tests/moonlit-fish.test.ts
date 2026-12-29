import { Group, Mesh, MeshStandardMaterial, ShaderLib, SphereGeometry, Vector4 } from 'three';
import { expect, test } from 'vitest';
import { AURORA, DAYLIGHT } from '../src/rendering/light';
import { moonlitFish } from '../src/rendering/moonlit-fish';

type Shader = Parameters<MeshStandardMaterial['onBeforeCompile']>[0];
const compiled = (floes: Vector4[], strength = 0.2) => {
  const material = new MeshStandardMaterial(), fish = new Group().add(new Mesh(new SphereGeometry(), material));
  moonlitFish(fish, floes, strength);
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader } as unknown as Shader;
  material.onBeforeCompile(shader, null as never);
  return { shader, material };
};

test('a fish knows where the floes are now, not where they were at the start', () => {
  const floes = [new Vector4(), new Vector4()], { shader } = compiled(floes);
  expect(shader.fragmentShader).toContain('uniform vec4 uFishFloes[2];');
  floes[1]!.set(3, 4, 1, 0);
  expect(shader.uniforms.uFishFloes!.value[1].toArray()).toEqual([3, 4, 1, 0]);
});

test('a fish shines against water only, and gets darker against snow', () => {
  const { fragmentShader } = compiled([new Vector4()]).shader;
  expect(fragmentShader).toMatch(/totalEmissiveRadiance \+= .*\(1\.0 - fishSnow\);/);
  const share = /outgoingLight \*= mix\(1\.0, ([\d.]+), fishSnow\);/.exec(fragmentShader);
  expect(Number(share?.[1])).toBeGreaterThan(0);
  expect(Number(share?.[1])).toBeLessThan(1);
  // It has to be known before it is used, and used before the picture is written.
  expect(fragmentShader.indexOf('float fishSnow =')).toBeLessThan(fragmentShader.indexOf('outgoingLight *='));
  expect(fragmentShader.indexOf('outgoingLight *=')).toBeLessThan(fragmentShader.indexOf('#include <opaque_fragment>'));
});

test('courses of different lengths do not share a shader', () => {
  const key = (n: number) => compiled(Array.from({ length: n }, () => new Vector4())).material.customProgramCacheKey();
  expect(key(9)).not.toBe(key(10));
});

test('only the night has light of its own for fish and marks', () => {
  expect(DAYLIGHT.night).toBeUndefined();
  expect(AURORA.night!.shimmer).toBeGreaterThan(0);
  expect(AURORA.night!.marks).toBeGreaterThan(1);
});
