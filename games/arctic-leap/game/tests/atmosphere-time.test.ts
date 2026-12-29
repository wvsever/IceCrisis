import { expect, test } from 'vitest';
import { uniform } from 'three/tsl';
import { atmosphereTime } from '../src/rendering/atmosphere-time';
import { auroraGlow } from '../src/rendering/aurora';
import { AURORA, LIGHTS } from '../src/rendering/light';
import { QUALITY } from '../src/rendering/quality';
import { createDaylightSun, createNodeSky } from '../src/rendering/webgpu-lighting';

test('night animation follows supplied game time, freezes on pause and resets without wall time', () => {
  const ticks = [0, 0.5, 2, 2, 4, 0];
  expect(ticks.map(t => atmosphereTime(t, false))).toEqual(ticks);
  expect(ticks.map(t => atmosphereTime(t, true))).toEqual(ticks.map(() => 0));
  for (const invalid of [-1, NaN, Infinity, -Infinity]) expect(atmosphereTime(invalid, false)).toBe(0);
  expect(auroraGlow(atmosphereTime(2, false))).toBe(auroraGlow(atmosphereTime(2, false)));
  expect(auroraGlow(atmosphereTime(4, true))).toBe(auroraGlow(0));
});

test('native display and indirect sky graphs construct for each existing profile and quality', () => {
  for (const light of Object.values(LIGHTS)) for (const quality of Object.values(QUALITY)) {
    const clock = uniform(0);
    const display = createNodeSky(quality.cloudDetail, light, true, undefined, clock);
    const indirect = createNodeSky(quality.cloudDetail, light, false);
    const sun = createDaylightSun(quality, light);
    try {
      expect(display.material.colorNode).toBeTruthy();
      expect(indirect.material.colorNode).toBeTruthy();
      expect(display.material.toneMapped).toBe(true);
      expect(indirect.material.toneMapped).toBe(false);
      expect(sun.color.equals(light.sun.color)).toBe(true);
      expect(sun.intensity).toBe(light.sun.intensity);
      expect(sun.shadow.mapSize.x).toBe(quality.shadowSize);
      clock.value = atmosphereTime(10, false);
      expect(clock.value).toBe(10);
    } finally {
      display.geometry.dispose();
      display.material.dispose();
      indirect.geometry.dispose();
      indirect.material.dispose();
      sun.shadow.dispose();
    }
  }
  expect(AURORA.night).toBeDefined();
});
