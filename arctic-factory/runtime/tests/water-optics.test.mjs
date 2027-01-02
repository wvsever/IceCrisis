import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WATER_IOR, WATER_PROFILES, waterOpticalPath, waterTransmission } from '../src/water-optics.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);

test('two-leg optical path is exact at normal incidence and finite at grazing', () => {
  near(waterOpticalPath(3, 1), 6);
  near(waterOpticalPath(3, 0), 3 + 3 / Math.sqrt(1 - 1 / WATER_IOR ** 2));
  for (const cosine of [0, 0.25, 0.5, 0.75, 1]) {
    assert.equal(waterOpticalPath(0, cosine), 0);
    assert.ok(waterOpticalPath(10, cosine) >= 20);
  }
  assert.ok(waterOpticalPath(3, 0) > waterOpticalPath(3, 0.5));
  assert.ok(waterOpticalPath(3, 0.5) > waterOpticalPath(3, 1));
});

test('all profiles have bounded, ordered and depth-monotonic transmission', () => {
  for (const profile of Object.keys(WATER_PROFILES)) {
    assert.deepEqual(waterTransmission(profile, 0, 0), [1, 1, 1]);
    for (const cosine of [0, 0.5, 1]) {
      let previous = [1, 1, 1];
      for (const depth of [0.1, 0.5, 1, 3, 10, 100, 1000]) {
        const value = waterTransmission(profile, depth, cosine);
        assert.ok(value.every((v, i) => Number.isFinite(v) && v >= 0 && v <= previous[i]));
        assert.ok(value[0] <= value[1] && value[1] <= value[2]);
        previous = value;
      }
    }
  }
});

test('clear water retains more submerged light than fjord or harbour profiles', () => {
  const clear = waterTransmission('clear', 2, 0.5);
  const fjord = waterTransmission('fjord', 2, 0.5);
  const harbour = waterTransmission('harbour', 2, 0.5);
  assert.ok(clear.every((v, i) => v > fjord[i] && fjord[i] > harbour[i]));
  near(waterTransmission('fjord', 1, 1)[0], Math.exp(-0.85 * 2));
});

test('invalid depths, cosines and inherited or unknown profile names are refused', () => {
  for (const [depth, cosine] of [[-1, 1], [NaN, 1], [Infinity, 1], [1, -0.01], [1, 1.01], [1, NaN], [Number.MAX_VALUE, 0]])
    assert.throws(() => waterOpticalPath(depth, cosine), RangeError);
  for (const profile of ['unknown', '__proto__', 'constructor', null])
    assert.throws(() => waterTransmission(profile, 1, 1), RangeError);
});
