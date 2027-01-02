import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reflectionAxisConfidence } from '../../../arctic-engine/water/reflection-confidence.mjs';
import { validateReflectionProfile } from '../src/water-reflection.js';

class Scalar {
  constructor(value) { this.value = value; }
  valueOf() { return this.value; }
  min(n) { return new Scalar(Math.min(this.value, Number(n))); }
  max(n) { return new Scalar(Math.max(this.value, Number(n))); }
  abs() { return new Scalar(Math.abs(this.value)); }
  clamp(lo, hi) { return new Scalar(Math.min(hi, Math.max(lo, this.value))); }
  oneMinus() { return new Scalar(1 - this.value); }
  div(n) { return new Scalar(this.value / Number(n)); }
  mul(n) { return new Scalar(this.value * Number(n)); }
  add(n) { return new Scalar(this.value + Number(n)); }
}
const confidence = (uv, width) => Number(reflectionAxisConfidence(new Scalar(uv), new Scalar(width)));

test('shared edge confidence is zero outside capture and one in the interior', () => {
  for (const uv of [-2, -0.01, 0, 1, 1.01, 3]) assert.equal(confidence(uv, 0.1), 0);
  for (const uv of [0.2, 0.5, 0.8]) assert.equal(confidence(uv, 0.1), 1);
  assert.equal(confidence(0.05, 0.1), 0.5);
  assert.ok(Math.abs(confidence(0.95, 0.1) - 0.5) < 1e-12);
});
test('confidence is equivalent to the original smoothstep for finite footprints', () => {
  for (const width of [-0.1, 0, 0.002, 0.02, 0.1, 0.5, 2])
    for (let i = -10; i <= 110; i++) {
      const uv = i / 100;
      const t = Math.max(0, Math.min(1, Math.min(uv, 1 - uv) / Math.max(0.002, Math.abs(width))));
      assert.ok(Math.abs(confidence(uv, width) - t * t * (3 - 2 * t)) < 1e-12);
    }
});
test('larger filter footprints reduce confidence near the edge', () => {
  assert.ok(confidence(0.03, 0.1) < confidence(0.03, 0.02));
  assert.equal(confidence(0.001, 0), 0.5);
});
test('profile selection is explicit', () => {
  for (const profile of ['legacy', 'confidence']) assert.equal(validateReflectionProfile(profile), profile);
  for (const profile of [null, 'unknown', '__proto__', ['confidence']])
    assert.throws(() => validateReflectionProfile(profile), RangeError);
});
