import test from 'node:test';
import assert from 'node:assert/strict';
import { formationTint, ROCK_DOMAINS, cliffBeddingUV, cliffBeddingGradient } from '../src/rock-domains.js';

// Evaluate the same expression with scalar arithmetic, rather than duplicating its formula.
const n = v => ({ v, mul: k => n(v * k), div: k => n(v / k), add: other => n(v + other.v) });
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

const coord = (x, y, z) => ({ x: n(x), y: n(y), z: n(z) });
const pair = (a, b) => [a.v, b.v];

test('cliff bedding samples the along-fjord footprint', () => {
  assert.deepEqual(cliffBeddingGradient(coord(0, 0, 210), pair), [0, 0.01]);
  assert.deepEqual(cliffBeddingGradient(coord(0, 0, -210), pair), [0, -0.01]);
});

test('cliff bedding gradient matches the linear UV finite difference at fixed warp', () => {
  const p = [1200, 460, -5400], warp = n(0.6);
  for (const delta of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [6, -2, 45], [-23, 8, -31]]) {
    const before = cliffBeddingUV(coord(...p), warp, pair);
    const after = cliffBeddingUV(coord(...p.map((v, i) => v + delta[i])), warp, pair);
    const gradient = cliffBeddingGradient(coord(...delta), pair);
    for (let i = 0; i < 2; i++) assert.ok(Math.abs(after[i] - before[i] - gradient[i]) < 1e-12);
  }
});

test('cliff bedding preserves position and warp mapping', () => {
  const uv = cliffBeddingUV(coord(900, 450, -10500), n(0.5), pair);
  assert.deepEqual(uv, [(450 + 99 + 95) / 900, -0.5]);
  assert.deepEqual(cliffBeddingGradient(coord(900, 450, 0), pair), [(450 + 99) / 900, 0]);
});
