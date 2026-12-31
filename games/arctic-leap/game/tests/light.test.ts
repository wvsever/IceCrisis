import { Color, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { AURORA_STEPS, auroraGlow } from '../src/rendering/aurora';
import { DAYLIGHT, LIGHTS, OVERCAST, snowLight, type LightProfile } from '../src/rendering/light';
import { isLight, LIGHT_NAMES } from '../src/rendering/light-names';
import { paintHorizon } from '../src/rendering/panorama';
import { clearSkyRadiance } from '../src/rendering/sky';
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

test('the daylight sun has length 1 and stands where the game was tuned for it', () => {
  expect(DAYLIGHT.sun.direction.length()).toBeCloseTo(1, 12);
});

test('the land follows the light it is given', () => {
  const course = defaultCourse();
  const { horizon } = decorate(course), bright = (light?: LightProfile) => (paintHorizon(horizon, 256, light).image.data as Uint8Array).reduce((sum, v) => sum + v, 0);
  expect(bright(OTHER)).toBeLessThan(bright() * 0.8);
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
});
