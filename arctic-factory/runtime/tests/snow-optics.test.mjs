import test from 'node:test';
import assert from 'node:assert/strict';
import { snowStateFactors, slushSurfaceWeights, seaIceOpticalFactors, frozenRunoffCoverage } from '../src/snow-optics.js';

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

test('slush does not create snow on bare wet ice or on dry surfaces', () => {
  assert.deepEqual(slushSurfaceWeights(0, 0.8, 1), { clods: 0, liquid: 0.8 });
  assert.deepEqual(slushSurfaceWeights(1, 0, 1), { clods: 0, liquid: 0 });
  assert.deepEqual(slushSurfaceWeights(1, 1, 1), { clods: 1, liquid: 0 });
});

test('liquid and clod weights are continuous, bounded and conserve visual coverage', () => {
  for (let i = 0; i <= 20; i++) {
    for (let j = 0; j <= 20; j++) {
      for (let k = 0; k <= 20; k++) {
        const coverage = i / 20, wet = j / 20, grains = k / 20;
        const { clods, liquid } = slushSurfaceWeights(coverage, wet, grains);
        assert.ok(clods >= 0 && clods <= wet + 1e-12);
        assert.ok(liquid >= 0 && liquid <= wet + 1e-12);
        assert.ok(Math.abs(clods + liquid - wet) < 1e-12);
        if (i > 0) {
          const prior = slushSurfaceWeights((i - 1) / 20, wet, grains);
          assert.ok(clods >= prior.clods - 1e-12);
          assert.ok(liquid <= prior.liquid + 1e-12);
        }
      }
    }
  }
});

test('sea ice optical variation preserves masked surfaces', () => {
  for (const clarity of [0, 0.25, 0.5, 0.75, 1]) {
    assert.deepEqual(seaIceOpticalFactors(clarity, 0), { pathScale: 1, scatterScale: 1 });
  }
});

test('clear sea ice has a longer optical path and less diffuse scattering', () => {
  for (const exposure of [0.25, 0.5, 1]) {
    let previous = seaIceOpticalFactors(0, exposure);
    for (let i = 1; i <= 100; i++) {
      const current = seaIceOpticalFactors(i / 100, exposure);
      assert.ok(current.pathScale > previous.pathScale);
      assert.ok(current.scatterScale < previous.scatterScale);
      assert.ok(current.pathScale >= 0.8 - 1e-12 && current.pathScale <= 1.35 + 1e-12);
      assert.ok(current.scatterScale >= 0.72 - 1e-12 && current.scatterScale <= 1.05 + 1e-12);
      previous = current;
    }
  }
});

test('existing wavelength-dependent absorption preferentially removes red in clearer ice', () => {
  // Existing manifest absorption coefficients, without additional brine estimates.
  const coefficients = [0.142, 0.052, 0.0026];
  const transmission = clarity => coefficients.map(k => Math.exp(-k * 4 * seaIceOpticalFactors(clarity, 1).pathScale));
  const crust = transmission(0), clear = transmission(1);
  assert.ok(clear[0] / clear[2] < crust[0] / crust[2]);
  assert.ok(clear[0] < clear[1] && clear[1] < clear[2]);
});

test('frozen runoff requires both an existing frost cue and eligible runoff', () => {
  for (const x of [0, 0.25, 0.5, 0.75, 1]) {
    assert.equal(frozenRunoffCoverage(0, x), 0);
    assert.equal(frozenRunoffCoverage(x, 0), 0);
  }
  assert.equal(frozenRunoffCoverage(1, 1), 0.45);
});

test('frozen runoff coverage stays bounded and increases with both inputs', () => {
  for (let i = 0; i <= 20; i++) {
    for (let j = 0; j <= 20; j++) {
      const current = frozenRunoffCoverage(i / 20, j / 20);
      assert.ok(current >= 0 && current <= 0.45 + 1e-12);
      if (i) assert.ok(current >= frozenRunoffCoverage((i - 1) / 20, j / 20));
      if (j) assert.ok(current >= frozenRunoffCoverage(i / 20, (j - 1) / 20));
    }
  }
});
