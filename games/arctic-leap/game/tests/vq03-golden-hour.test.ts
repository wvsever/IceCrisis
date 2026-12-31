import { expect, test } from 'vitest';
import { AURORA, DAYLIGHT, GOLDEN_HOUR, LIGHTS } from '../src/rendering/light';
import { isLight } from '../src/rendering/light-names';
import { clearSkyRadiance, sunGlsl } from '../src/rendering/sky';
import { createDaylightSun, createNodeSky } from '../src/rendering/webgpu-lighting';
import { QUALITY } from '../src/rendering/quality';

test('golden hour is an explicit warm low-sun profile without night-only effects', () => {
  expect(isLight('golden-hour')).toBe(true);
  expect(LIGHTS['golden-hour']).toBe(GOLDEN_HOUR);
  expect(GOLDEN_HOUR.sun.direction.length()).toBeCloseTo(1, 12);
  expect(GOLDEN_HOUR.sun.direction.y).toBeGreaterThan(0);
  expect(GOLDEN_HOUR.sun.direction.y).toBeLessThan(DAYLIGHT.sun.direction.y);
  expect(GOLDEN_HOUR.sun.color.r / GOLDEN_HOUR.sun.color.b).toBeGreaterThan(DAYLIGHT.sun.color.r / DAYLIGHT.sun.color.b);
  // Its light rakes: much less of it falls on level ice than by day, although the exposure for the hour makes the beam itself bright.
  const level = ({ sun }: typeof DAYLIGHT) => sun.intensity * sun.direction.y;
  expect(level(GOLDEN_HOUR)).toBeLessThan(level(DAYLIGHT) / 2);
  expect(GOLDEN_HOUR.exposure).toBe(DAYLIGHT.exposure);
  expect(GOLDEN_HOUR.night).toBeUndefined();
  expect(AURORA.night).toBeDefined();
  expect(sunGlsl(GOLDEN_HOUR)).not.toBe(sunGlsl(DAYLIGHT));
});

test('golden hour shares a warm horizon and cool zenith across the sky and directional source', () => {
  const { x, z } = GOLDEN_HOUR.sun.direction, horizon = clearSkyRadiance(x, 0, z, GOLDEN_HOUR), away = clearSkyRadiance(-x, 0, -z, GOLDEN_HOUR);
  const zenith = clearSkyRadiance(0, 1, 0, GOLDEN_HOUR);
  expect(horizon[0]).toBeGreaterThan(horizon[2] * 1.5);
  expect(away[2]).toBeGreaterThan(away[0]);
  expect(zenith[2]).toBeGreaterThan(zenith[0]);
  for (const value of [...horizon, ...zenith]) expect(Number.isFinite(value) && value >= 0).toBe(true);
  const sun = createDaylightSun(QUALITY.medium, GOLDEN_HOUR);
  const sky = createNodeSky(QUALITY.medium.cloudDetail, GOLDEN_HOUR);
  try {
    expect(sun.color.equals(GOLDEN_HOUR.sun.color)).toBe(true);
    expect(sun.intensity).toBe(GOLDEN_HOUR.sun.intensity);
    expect(sky.material.colorNode).toBeTruthy();
  } finally {
    sun.shadow.dispose();
    sky.geometry.dispose();
    sky.material.dispose();
  }
});
