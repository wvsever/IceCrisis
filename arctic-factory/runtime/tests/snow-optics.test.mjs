import test from 'node:test';
import assert from 'node:assert/strict';
import { snowStateFactors } from '../src/snow-optics.js';

test('dry unconsolidated snow retains the prior optical response', () => {
  assert.deepEqual(snowStateFactors(0, 0), { albedo: 1, roughnessReduction: 0, relief: 1, glint: 1 });
});

test('compaction reduces brightness, roughness, relief and sparkle continuously', () => {
  let prev = snowStateFactors(0, 0);
  for (let i = 1; i <= 100; i++) {
    const next = snowStateFactors(i / 100, 0);
    assert.ok(next.albedo < prev.albedo);
    assert.ok(next.roughnessReduction > prev.roughnessReduction);
    assert.ok(next.relief < prev.relief);
    assert.ok(next.glint < prev.glint);
    prev = next;
  }
});

test('wetness suppresses relief and sparkle without doubling wet albedo or roughness adjustments', () => {
  for (const packed of [0, 0.25, 0.5, 1]) {
    const dry = snowStateFactors(packed, 0);
    const wet = snowStateFactors(packed, 1);
    assert.equal(wet.albedo, dry.albedo);
    assert.equal(wet.roughnessReduction, dry.roughnessReduction);
    assert.ok(wet.relief < dry.relief);
    assert.ok(wet.glint < dry.glint);
    assert.ok(Math.abs(wet.relief - 0.4) < 1e-12);
    assert.ok(Math.abs(wet.glint - 0.1) < 1e-12);
  }
});
