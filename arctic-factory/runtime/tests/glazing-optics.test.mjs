import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GLASS_IOR, GLASS_F0, GLASS_BACKING_FLOOR, GLASS_BACKING_NEUTRAL_SHARE, glazingTransmission, clearPaneWeight } from '../src/glazing-optics.js';

// Scalar interpreter for the small TSL arithmetic contract. Exercises the same
// expressions as the shader; actual node compilation is covered by browser captures.
class Scalar {
  constructor(value) { this.value = value; }
  valueOf() { return this.value; }
  clamp(lo, hi) { return new Scalar(Math.min(hi, Math.max(lo, this.value))); }
  oneMinus() { return new Scalar(1 - this.value); }
  pow(n) { return new Scalar(this.value ** n); }
  mul(n) { return new Scalar(this.value * n); }
  add(n) { return new Scalar(this.value + Number(n)); }
  div(n) { return new Scalar(this.value / n); }
}
const s = n => new Scalar(n);
const t = n => Number(glazingTransmission(s(n)));
const weight = (b, c, signal) => Number(clearPaneWeight(s(b), s(c), s(signal)));

test('four dielectric interfaces have bounded monotonic transmission', () => {
  assert.equal(GLASS_IOR, 1.5);
  assert.ok(Math.abs(GLASS_F0 - 0.04) < 1e-12);
  assert.equal(t(0), 0);
  assert.equal(t(-1), 0);
  assert.ok(Math.abs(t(1) - 6 / 7) < 1e-12);
  assert.equal(t(2), t(1));
  let previous = 0;
  for (let i = 0; i <= 100; i++) {
    const through = t(i / 100);
    assert.ok(Number.isFinite(through) && through >= previous && through <= 1);
    previous = through;
  }
});

test('only clear windows receive lifted backing, not lamps, blinds or signals', () => {
  assert.equal(weight(1, 0, 0), 1);
  assert.equal(weight(0, 0, 0), 0);
  assert.equal(weight(1, 1, 0), 0);
  assert.equal(weight(1, 0, 1), 0);
  assert.equal(weight(1, 0.5, 0), 0.5);
  assert.ok(GLASS_BACKING_FLOOR > 0 && GLASS_BACKING_FLOOR < 0.2);
  assert.ok(GLASS_BACKING_NEUTRAL_SHARE > 0 && GLASS_BACKING_NEUTRAL_SHARE <= 1);
});
