import { expect, test } from 'vitest';
import { uniform } from 'three/tsl';
import { AURORA } from '../src/rendering/light';
import { nightCurtainLayers } from '../src/rendering/node-night-sky';
import { createNodeSky } from '../src/rendering/webgpu-lighting';
import { QUALITY } from '../src/rendering/quality';

test('night sky complexity stays bounded and the environment bake uses one broad layer', () => {
  expect(Object.values(QUALITY).map(q => nightCurtainLayers(q.cloudDetail, true))).toEqual([1, 2, 3]);
  for (const n of [-10, 0, 3, 6, 1000, NaN, Infinity]) {
    expect(nightCurtainLayers(n, false)).toBe(1);
    expect(nightCurtainLayers(n, true)).toBeGreaterThanOrEqual(1);
    expect(nightCurtainLayers(n, true)).toBeLessThanOrEqual(3);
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
