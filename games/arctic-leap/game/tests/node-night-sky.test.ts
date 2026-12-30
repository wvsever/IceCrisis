import { expect, test } from 'vitest';
import { uniform } from 'three/tsl';
import { AURORA } from '../src/rendering/light';
import { AURORA_STEPS } from '../src/rendering/aurora';
import { auroraSteps } from '../src/rendering/aurora-node';
import { createNodeSky } from '../src/rendering/webgpu-lighting';
import { QUALITY, type QualityName } from '../src/rendering/quality';

test('the northern lights take as many steps as in WebGL, and the light on the ice always the fewest', () => {
  for (const [name, q] of Object.entries(QUALITY)) expect(auroraSteps(q.cloudDetail, true)).toBe(AURORA_STEPS[name as QualityName]);
  for (const n of [-10, 0, 3, 6, 1000, NaN, Infinity]) {
    expect(auroraSteps(n, false)).toBe(AURORA_STEPS.low);
    expect(auroraSteps(n, true)).toBeGreaterThanOrEqual(AURORA_STEPS.low);
    expect(auroraSteps(n, true)).toBeLessThanOrEqual(AURORA_STEPS.high);
  }
});

test('night display and bake accept an explicit time and preserve material ownership', () => {
  const time = uniform(0), strength = uniform(1);
  for (const q of Object.values(QUALITY)) {
    for (const display of [true, false]) {
      const sky = createNodeSky(q.cloudDetail, AURORA, display, uniform(1), time, strength);
      try {
        expect(sky.material.colorNode).toBeTruthy();
        expect(sky.material.toneMapped).toBe(display);
        expect(sky.material.fog).toBe(false);
        expect(sky.material.depthWrite).toBe(false);
        time.value = 25;
        strength.value = 0;
      } finally {
        sky.geometry.dispose();
        sky.material.dispose();
      }
    }
  }
});
