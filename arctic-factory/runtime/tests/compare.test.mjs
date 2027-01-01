import assert from 'node:assert/strict';
import test from 'node:test';
import { difference, suspects } from '../compare.mjs';

const W = 640, H = 360;
/** A grey picture from a brightness per point. */
function picture(at) { const pixels = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) pixels.fill(Math.max(0, Math.min(255, at(x, y))), (y * W + x) * 3, (y * W + x) * 3 + 3); return { width: W, height: H, channels: 3, pixels }; }
/** The same number for the same place, from 0 to 1. */
const noise = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32; };
const soft = (x, y) => { let s = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) s += noise(x + i, y + j); return 128 + (s / 25 - 0.5) * 400; };
const kinds = p => new Set(suspects(p).suspects.map(s => s.kind));

test('a pattern that comes back is found, with its distance; uneven ground and a skyline are not', () => {
  const found = suspects(picture((x, y) => soft(x % 40, y % 32))).suspects.filter(s => s.kind === 'repeats');
  assert.ok(found.length > 10);
  assert.ok(found.every(({ every: [x, y] }) => x % 40 === 0 && y % 32 === 0), JSON.stringify(found[0]));
  assert.deepEqual(kinds(picture(soft)), new Set());
  assert.ok(!kinds(picture((x, y) => y < x / 3 ? 190 : 60)).has('repeats'));
});

test('light and dark without detail, and flat ground close by, are found where they are', () => {
  assert.deepEqual(kinds(picture((x, y) => y < 120 ? 255 : soft(x, y))), new Set(['blown']));
  assert.deepEqual(kinds(picture((x, y) => y > 240 ? 2 : soft(x, y))), new Set(['crushed']));
  const flat = suspects(picture((x, y) => y > 200 ? 140 : soft(x, y))).suspects;
  assert.ok(flat.length && flat.every(s => s.kind === 'flat' && s.box[1] >= 0.66));
});

test('a difference is measured and placed; other sizes are refused', () => {
  const a = picture(soft), b = picture((x, y) => soft(x, y) + (x < 40 && y < 40 ? 50 : 0)), same = difference(a, a), d = difference(a, b);
  assert.deepEqual([same.mean, same.changedShare, same.most], [0, 0, null]);
  assert.ok(Math.abs(d.changedShare - 1600 / W / H) < 1e-3); assert.deepEqual(d.most, [0, 0, 1 / 16, 1 / 9]);
  assert.throws(() => difference(a, { ...b, width: 320 }), /sizes differ/);
});
