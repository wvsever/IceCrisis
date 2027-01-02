import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudCoverageEdges } from '../src/cloud-coverage.js';

// Numerical reference for the smoothstep used by the existing TSL cloud layer.
function opacity(density, cover) {
  const [lo, hi] = cloudCoverageEdges(cover);
  const t = Math.max(0, Math.min(1, (density - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

test('clear and overcast recipes reach exact coverage endpoints', () => {
  for (let i = 0; i <= 100; i++) {
    assert.equal(opacity(i / 100, 0), 0);
    assert.equal(opacity(i / 100, 1), 1);
  }
});

test('more cloud cover never reduces opacity for a fixed density', () => {
  for (let i = 0; i <= 100; i++) {
    let last = 0;
    for (let j = 0; j <= 100; j++) {
      const next = opacity(i / 100, j / 100);
      assert.ok(next >= last - 1e-12 && next >= 0 && next <= 1);
      last = next;
    }
  }
});

test('partial coverage retains density variation and rejects invalid input', () => {
  assert.equal(opacity(0, 0.5), 0);
  assert.equal(opacity(1, 0.5), 1);
  assert.ok(opacity(0.5, 0.5) > 0 && opacity(0.5, 0.5) < 1);
  for (const invalid of [-0.1, 1.1, NaN, Infinity, undefined]) {
    assert.throws(() => cloudCoverageEdges(invalid), RangeError);
  }
});
