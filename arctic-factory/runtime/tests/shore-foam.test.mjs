import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shoreFoamCoverage, validateShoreFoamProfile } from '../src/shore-foam.js';

// Interpret the same scalar operations used by TSL; this is not shader compilation.
class Scalar {
  constructor(value) { this.value = value; }
  valueOf() { return this.value; }
  clamp(lo, hi) { return new Scalar(Math.min(hi, Math.max(lo, this.value))); }
  max(n) { return new Scalar(Math.max(this.value, Number(n))); }
  add(n) { return new Scalar(this.value + Number(n)); }
  sub(n) { return new Scalar(this.value - Number(n)); }
  mul(n) { return new Scalar(this.value * Number(n)); }
  div(n) { return new Scalar(this.value / Number(n)); }
  oneMinus() { return new Scalar(1 - this.value); }
}
const smooth = (lo, hi, x) => {
  const t = Math.min(1, Math.max(0, (Number(x) - lo) / (hi - lo)));
  return new Scalar(t * t * (3 - 2 * t));
};
function coverage({ contact = 1, depth = 0.1, ice = 0, wind = 1, lace = 0.8, near = 1 } = {}) {
  return Number(shoreFoamCoverage(...[contact, depth, ice, wind, lace, near].map(v => new Scalar(v)), smooth));
}
test('rock foam vanishes away from contact, in deep water, over ice and outside map', () => {
  for (const options of [{ contact: 0 }, { depth: 2.4 }, { ice: 0.2 }, { near: 0 }, { lace: 0 }])
    assert.equal(coverage(options), 0);
  assert.ok(coverage() > 0);
});
test('local wind increases foam and depth attenuates it', () => {
  assert.ok(coverage({ wind: 1.35 }) > coverage({ wind: 0.3 }));
  assert.ok(coverage({ depth: 0.2 }) > coverage({ depth: 1.5 }));
  assert.ok(coverage({ lace: 0.8 }) > coverage({ lace: 0.2 }));
  assert.ok(Math.abs(coverage({ near: 0.5 }) - coverage() / 2) < 1e-12);
});
test('foam coverage is bounded under extreme finite inputs', () => {
  for (const contact of [-1, 0, 0.5, 1, 2])
    for (const depth of [-1, 0, 0.5, 3])
      for (const wind of [-1, 0.3, 0.8, 1.35, 3])
        for (const lace of [-1, 0.5, 2]) {
          const value = coverage({ contact, depth, wind, lace });
          assert.ok(Number.isFinite(value) && value >= 0 && value <= 0.48 + 1e-12);
        }
});
test('coastal profile is explicit and invalid values are rejected', () => {
  for (const profile of ['legacy', 'coastal']) assert.equal(validateShoreFoamProfile(profile), profile);
  for (const profile of ['unknown', '__proto__', null, ['coastal']])
    assert.throws(() => validateShoreFoamProfile(profile), RangeError);
});
