import { Color, Mesh, ShaderMaterial, Vector3, type Object3D } from 'three';
import { expect, test } from 'vitest';
import { Effects } from '../src/rendering/effects';
import { AURORA_STEPS, auroraGlow } from '../src/rendering/aurora';
import { DAYLIGHT, dimmed, LIGHTS, OVERCAST, snowLight, type LightProfile } from '../src/rendering/light';
import { isLight, LIGHT_NAMES } from '../src/rendering/light-names';
import { Ocean } from '../src/rendering/ocean';
import { paintHorizon } from '../src/rendering/panorama';
import { QUALITY } from '../src/rendering/quality';
import { clearSkyRadiance, createSky, skyGlsl, sunGlsl } from '../src/rendering/sky';
import { decorate } from '../src/world/decoration';
import { defaultCourse } from './helpers';

/** A light that no one would choose, so that nothing of the daylight can hide in it. */
const OTHER: LightProfile = {
  name: 'other',
  sun: { direction: new Vector3(0.6, 0.48, 0.64), color: new Color(0.11, 0.22, 0.33), intensity: 1 },
  sky: {
    horizon: [0.01, 0.02, 0.03], middle: [0.04, 0.05, 0.06], zenith: [0.07, 0.08, 0.09], glow: [0.012, 0.013, 0.014],
    cloud: [0.015, 0.016, 0.017], cloudAtSun: [0.018, 0.019, 0.021], disc: [0.022, 0.023, 0.024], discStrength: 3,
  },
  haze: new Color(0.12, 0.23, 0.34),
  exposure: 1,
};
const shaders = (object: Object3D) => {
  const found: ShaderMaterial[] = [];
  object.traverse((o) => { const { material } = o as Partial<Mesh>; if (material instanceof ShaderMaterial) found.push(material); });
  return found;
};

test('the daylight sun has length 1 and stands where the game was tuned for it', () => {
  expect(DAYLIGHT.sun.direction.length()).toBeCloseTo(1, 12);
  expect(sunGlsl(DAYLIGHT)).toBe('const vec3 SUN = vec3(-0.84360, 0.47943, -0.24185);');
});

test('no sky colour of the daylight is left in another light', () => {
  const sky = (createSky(3, OTHER).material as ShaderMaterial).fragmentShader;
  for (const color of Object.values(DAYLIGHT.sky)) if (typeof color !== 'number') expect(sky).not.toContain(`vec3(${color.map((n) => n.toFixed(5)).join(', ')})`);
  for (const color of Object.values(OTHER.sky)) if (typeof color !== 'number') expect(sky).toContain(`vec3(${color.map((n) => n.toFixed(5)).join(', ')})`);
  expect(clearSkyRadiance(0, 1, 0, OTHER)[2]).toBeLessThan(0.1);
});

test('water, effects and land all follow the light they are given', () => {
  const course = defaultCourse(), ocean = new Ocean(course, QUALITY.medium, OTHER);
  expect(ocean.mesh.material.fragmentShader).toContain(skyGlsl(OTHER));
  expect(ocean.mesh.material.uniforms.uSunColor!.value).toBe(OTHER.sun.color);
  const day = shaders(new Effects(course, 'high').group), other = shaders(new Effects(course, 'high', undefined, OTHER).group);
  expect(other).toHaveLength(day.length);
  other.forEach((m, i) => {
    expect(m.fragmentShader).toContain('vec3(0.1200, 0.2300, 0.3400)');
    expect(m.fragmentShader).not.toBe(day[i]!.fragmentShader);
    expect(m.vertexShader + m.fragmentShader).not.toMatch(/0\.8436|0\.2418|0\.2419/);
  });
  const { horizon } = decorate(course), bright = (light?: LightProfile) => (paintHorizon(horizon, 256, light).image.data as Uint8Array).reduce((sum, v) => sum + v, 0);
  expect(bright(OTHER)).toBeLessThan(bright() * 0.8);
});

test('daylight shaders know nothing of the night', () => {
  const course = defaultCourse(), sky = createSky(3).material as ShaderMaterial, water = new Ocean(course, QUALITY.medium).mesh.material;
  for (const { fragmentShader, uniforms, defines } of [sky, water]) {
    expect(fragmentShader).not.toMatch(/aurora|stars|moonFace/i);
    expect(uniforms.uAurora).toBeUndefined();
    expect(defines.AURORA_STEPS).toBeUndefined();
  }
  expect(dimmed(DAYLIGHT)).toBe('');
});

test('every light that can be chosen exists, and nothing else can be', () => {
  expect(Object.keys(LIGHTS)).toEqual([...LIGHT_NAMES]);
  for (const name of LIGHT_NAMES) {
    expect(isLight(name)).toBe(true);
    expect(LIGHTS[name].name).toBe(name);
    expect(LIGHTS[name].sun.direction.length()).toBeCloseTo(1, 12);
  }
  for (const other of ['', 'night', 'toString', null, undefined, 1]) expect(isLight(other)).toBe(false);
});

test('the northern lights brighten and fade slowly, and never flash', () => {
  for (let t = 0; t < 600; t += 0.1) {
    expect(auroraGlow(t)).toBeGreaterThan(0.55);
    expect(auroraGlow(t)).toBeLessThanOrEqual(1);
    // Less than three percent in a second.
    expect(Math.abs(auroraGlow(t + 1) - auroraGlow(t))).toBeLessThan(0.03);
  }
  expect(AURORA_STEPS.low).toBeLessThan(AURORA_STEPS.medium);
  expect(AURORA_STEPS.medium).toBeLessThan(AURORA_STEPS.high);
});

test('overcast uses diffuse neutral daylight without a visible solar disc or night effects', () => {
  expect(LIGHTS.overcast).toBe(OVERCAST);
  expect(OVERCAST.night).toBeUndefined();
  expect(OVERCAST.sky.discStrength).toBe(0);
  expect(OVERCAST.sky.disc).toEqual([0, 0, 0]);
  expect(OVERCAST.sun.intensity * OVERCAST.sun.color.r).toBeLessThan(DAYLIGHT.sun.intensity * DAYLIGHT.sun.color.r);
  expect(OVERCAST.exposure).toBeGreaterThan(0);
  for (const direction of [new Vector3(0, 1, 0), new Vector3(1, 0, 0), OVERCAST.sun.direction]) {
    const radiance = clearSkyRadiance(direction.x, direction.y, direction.z, OVERCAST);
    expect(radiance.every(v => Number.isFinite(v) && v > 0)).toBe(true);
    expect(Math.max(...radiance) / Math.min(...radiance)).toBeLessThan(1.5);
  }
  expect(snowLight(OVERCAST).r).toBeGreaterThan(0);
  expect(dimmed(OVERCAST)).toBe('');
  const sky = createSky(3, OVERCAST);
  try {
    expect(sky.material.fragmentShader).not.toMatch(/aurora|stars|moonFace/i);
    expect(sky.material.fragmentShader).toContain('vec3(0.00000, 0.00000, 0.00000)');
  } finally { sky.geometry.dispose(); sky.material.dispose(); }
});
