import { Group, Mesh, MeshStandardMaterial, ShaderLib, SphereGeometry, Vector4 } from 'three';
import { expect, test } from 'vitest';
import { fishIncidentTransmission, fishWaterLight, FISH_LIGHT_DEPTH_LIMIT } from '../src/rendering/moonlit-fish';
import { WATER_EXTINCTION } from '../src/rendering/water-extinction';

type Shader = Parameters<MeshStandardMaterial['onBeforeCompile']>[0];
const compile = (material: MeshStandardMaterial) => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader } as unknown as Shader;
  material.onBeforeCompile(shader, null as never);
  return shader;
};

test('incident light has identity above water, smooth entry and wavelength-dependent extinction', () => {
  expect(fishIncidentTransmission(1)).toEqual([1, 1, 1]);
  expect(fishIncidentTransmission(0)).toEqual([1, 1, 1]);
  const shallow = fishIncidentTransmission(-0.2), deep = fishIncidentTransmission(-0.55);
  expect(shallow[0]).toBeLessThan(shallow[1]!);
  expect(shallow[1]).toBeLessThan(shallow[2]!);
  deep.forEach((value, i) => {
    expect(value).toBeCloseTo(Math.exp(-WATER_EXTINCTION[i]! * 0.55), 12);
    expect(value).toBeLessThan(shallow[i]!);
    expect(value).toBeGreaterThan(0);
  });
  expect(fishIncidentTransmission(-0.000001)[0]).toBeCloseTo(1, 5);
  expect(fishIncidentTransmission(-100)).toEqual(fishIncidentTransmission(-FISH_LIGHT_DEPTH_LIMIT));
});

test('daylight uses actual per-fragment world height, not root position or camera distance', () => {
  const material = new MeshStandardMaterial(), geometry = new SphereGeometry();
  fishWaterLight([new Mesh(geometry, material)], []);
  const shader = compile(material), source = shader.fragmentShader;
  expect(source).toContain('inverseTransformDirection(-vViewPosition, viewMatrix) * length(vViewPosition)');
  expect(source).toContain('clamp(-fishWorld.y, 0.0, 3.0)');
  expect(source).toContain('exp(-vec3(0.85, 0.26, 0.12) * fishDepth)');
  expect(source.indexOf('outgoingLight *= exp(')).toBeLessThan(source.indexOf('#include <opaque_fragment>'));
  expect(source).not.toContain('uFishFloes');
});

test('night contrast and water attenuation compose once for all material slots and fish', () => {
  const a = new MeshStandardMaterial(), b = new MeshStandardMaterial(), geometry = new SphereGeometry();
  const version = a.version, floes = [new Vector4()];
  fishWaterLight([new Group().add(new Mesh(geometry, [a, b])), new Mesh(geometry, a)], floes, 0.24);
  expect(a.version).toBe(version + 1);
  for (const material of [a, b]) {
    const shader = compile(material), source = shader.fragmentShader;
    expect(shader.uniforms.uFishFloes!.value).toBe(floes);
    expect(source).toContain('float fishSnow =');
    expect(source.match(/float fishDepth =/g)).toHaveLength(1);
    expect(source.indexOf('outgoingLight *= mix(')).toBeLessThan(source.indexOf('outgoingLight *= exp('));
  }
  const key = a.customProgramCacheKey();
  fishWaterLight([new Mesh(geometry, a)], floes, 0.18);
  expect(a.customProgramCacheKey()).not.toBe(key);
  fishWaterLight([new Mesh(geometry, a)], floes);
  expect(a.customProgramCacheKey()).not.toBe(key);
  expect(compile(a).fragmentShader).not.toContain('uFishFloes');
});
