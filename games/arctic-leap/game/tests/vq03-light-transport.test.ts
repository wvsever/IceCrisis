import { expect, test } from 'vitest';
import { AURORA, DAYLIGHT, type LightProfile } from '../src/rendering/light';
import { createNodeSky, lightDiscEdges, lowerSkyRadiance } from '../src/rendering/webgpu-lighting';

test('angular disc edges use the authored light profile rather than daylight constants', () => {
  expect(lightDiscEdges(DAYLIGHT)).toEqual([0.99955, 0.9998]);
  expect(lightDiscEdges(AURORA)).toEqual(AURORA.sky.discEdge);
  const lowSun: LightProfile = {
    ...DAYLIGHT, name: 'diagnostic low sun',
    sky: { ...DAYLIGHT.sky, discEdge: [0.998, 0.999] },
  };
  expect(lightDiscEdges(lowSun)).toEqual([0.998, 0.999]);
  for (const profile of [DAYLIGHT, AURORA, lowSun]) {
    const [rim, core] = lightDiscEdges(profile);
    expect(rim).toBeLessThan(core);
    expect(core).toBeLessThanOrEqual(1);
  }
});

test('night lower hemisphere attenuates the same linear daylight radiance per channel', () => {
  const day = lowerSkyRadiance(DAYLIGHT);
  const night = lowerSkyRadiance(AURORA);
  expect(day).toEqual([0.006, 0.042, 0.066]);
  for (const i of [0, 1, 2] as const) {
    expect(night[i]).toBeCloseTo(day[i] * AURORA.night!.fill[i], 12);
    expect(night[i]).toBeLessThan(day[i]);
    expect(night[i]).toBeLessThan(AURORA.sky.horizon[i]);
  }
  // Exposure is applied by the renderer, not to radiance in the PMREM bake.
  expect(lowerSkyRadiance({ ...AURORA, exposure: 100 })).toEqual(night);
});

test('both display and linear environment node graphs accept the night profile', () => {
  for (const display of [true, false]) {
    const sky = createNodeSky(3, AURORA, display);
    try {
      expect(sky.material.colorNode).toBeTruthy();
      expect(sky.material.toneMapped).toBe(display);
      expect(sky.material.fog).toBe(false);
    } finally {
      sky.geometry.dispose();
      sky.material.dispose();
    }
  }
});
