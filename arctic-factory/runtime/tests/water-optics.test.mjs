import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WATER_IOR, WATER_PROFILES, waterOpticalPath, waterTransmission, waterOpticalPathNode, validateWaterOpticalProfile, submergedIceRadianceNode } from '../src/water-optics.js';

import { absorptionExpression } from '../../../arctic-engine/tsl/absorption.mjs';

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

// Scalar interpreter for the arithmetic used by the shared TSL expression.
// This checks algebra, not GPU shader compilation.
class Scalar {
  constructor(value) { this.value = value; }
  valueOf() { return this.value; }
  clamp(lo, hi) { return new Scalar(Math.min(hi, Math.max(lo, this.value))); }
  mul(n) { return new Scalar(this.value * Number(n)); }
  sub(n) { return new Scalar(this.value - Number(n)); }
  add(n) { return new Scalar(this.value + Number(n)); }
  div(n) { return new Scalar(this.value / Number(n)); }
  oneMinus() { return new Scalar(1 - this.value); }
  sqrt() { return new Scalar(Math.sqrt(this.value)); }
  max(n) { return new Scalar(Math.max(this.value, Number(n))); }
  negate() { return new Scalar(-this.value); }
  exp() { return new Scalar(Math.exp(this.value)); }
}
const s = n => new Scalar(n);

test('DEV optical selection is explicit and rejects invalid names', () => {
  for (const profile of ['legacy', 'clear', 'fjord', 'harbour'])
    assert.equal(validateWaterOpticalProfile(profile), profile);
  for (const profile of ['unknown', '__proto__', 'constructor', null, ['fjord']])
    assert.throws(() => validateWaterOpticalProfile(profile), RangeError);
});

test('shared node absorption and refracted path match the CPU reference channel by channel', () => {
  for (const profile of Object.keys(WATER_PROFILES))
    for (const depth of [0, 0.1, 0.5, 1, 3, 10, 100])
      for (const cosine of [0, 0.25, 0.5, 0.75, 1]) {
        const path = waterOpticalPathNode(s(depth), s(cosine));
        near(Number(path), waterOpticalPath(depth, cosine));
        const values = WATER_PROFILES[profile].map(k => Number(absorptionExpression(s(k), path, s(0))));
        values.forEach((value, i) => near(value, waterTransmission(profile, depth, cosine)[i]));
      }
  near(Number(waterOpticalPathNode(s(-1), s(2))), 0);
  near(Number(absorptionExpression(s(-1), s(5), s(0))), 1);
});

test('submerged ice radiance converges to the water body without double attenuation', () => {
  for (const [body, ice] of [[0.027, 0.18], [0.021, 0.16], [0.0065, 0.12], [0.3, 0.1]]) {
    const shade = t => Number(submergedIceRadianceNode(s(body), s(ice), s(t)));
    near(shade(0), body);
    near(shade(1), ice);
    near(shade(0.5), (body + ice) / 2);
    for (const profile of Object.keys(WATER_PROFILES)) {
      const at = depth => shade(waterTransmission(profile, depth, 0.25)[2]);
      assert.ok(Math.abs(at(2) - body) < Math.abs(at(0.5) - body));
      near(at(1000), body);
    }
  }
});
