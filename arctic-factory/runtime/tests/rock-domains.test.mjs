import test from 'node:test';
import assert from 'node:assert/strict';
import { formationTint, ROCK_DOMAINS } from '../src/rock-domains.js';

// Evaluate the same expression with scalar arithmetic, rather than duplicating its formula.
const n = v => ({ v, mul: k => n(v * k), add: other => n(v + other.v) });
const ops = {
  vec3: (...v) => v,
  mix: (a, b, t) => a.map((v, i) => v + (b[i] - v) * t.v),
  smoothstep: (a, b, x) => { const t = Math.max(0, Math.min(1, (x.v - a) / (b - a))); return n(t * t * (3 - 2 * t)); },
};
const local = [0.95, 0.99, 1.03];
const tint = (r, f, s = 0, l = 0) => formationTint(n(r), n(f), n(s), n(l), local, ops);
const luminance = a => a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;

test('formation tint has bounded dark and light end members', () => {
  assert.deepEqual(tint(0, 0), [...ROCK_DOMAINS.dark]);
  assert.deepEqual(tint(1, 1), [...ROCK_DOMAINS.light]);
  assert.ok(luminance(tint(1, 1)) / luminance(tint(0, 0)) > 1.5);
  for (const end of [ROCK_DOMAINS.dark, ROCK_DOMAINS.light]) {
    assert.ok(end.every(v => v >= 0.6 && v <= 1.35));
    assert.ok(Math.max(...end) / Math.min(...end) < 1.25);
  }
});

test('formation contacts are continuous, monotone and respond to bedding', () => {
  for (let i = 1; i <= 100; i++) {
    const a = luminance(tint((i - 1) / 100, (i - 1) / 100));
    const b = luminance(tint(i / 100, i / 100));
    assert.ok(b >= a && b - a < 0.04);
  }
  assert.ok(luminance(tint(0.5, 0.5, 0.3)) > luminance(tint(0.5, 0.5, -0.3)));
});

test('talus retains less of the formation contrast', () => {
  const contrast = l => luminance(tint(1, 1, 0, l)) - luminance(tint(0, 0, 0, l));
  assert.ok(Math.abs(contrast(1) / contrast(0) - ROCK_DOMAINS.talusRetention) < 1e-12);
});
