import assert from 'node:assert/strict';
import test from 'node:test';
import { reflectedGroundRadiance } from '../src/ground-light.js';

test('Lambertian reflected radiance conserves the incident energy and colour', () => {
  const input = [1000, 2000, 3000];
  assert.deepEqual(reflectedGroundRadiance(input, 0), [0, 0, 0]);
  for (const a of [0.22, 0.5, 1]) {
    const result = reflectedGroundRadiance(input, a);
    result.forEach((v, i) => assert.ok(Math.abs(v * Math.PI - input[i] * a) < 1e-9));
  }
  assert.deepEqual(reflectedGroundRadiance([0, 0, 0], 0.5), [0, 0, 0]);
});

test('snow-covered surroundings return more light than the historical fjord default', () => {
  const old = reflectedGroundRadiance([100, 200, 300], 0.22);
  const snow = reflectedGroundRadiance([100, 200, 300], 0.5);
  snow.forEach((v, i) => assert.ok(Math.abs(v / old[i] - 0.5 / 0.22) < 1e-12));
});

test('invalid reflectance or illuminance is rejected', () => {
  for (const a of [-1, 1.01, NaN, Infinity, '0.5']) assert.throws(() => reflectedGroundRadiance([1, 2, 3], a), RangeError);
  for (const v of [[1, 2], [-1, 2, 3], [1, Infinity, 3], null]) assert.throws(() => reflectedGroundRadiance(v, 0.5), RangeError);
});
