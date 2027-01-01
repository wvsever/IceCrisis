import { describe, expect, it } from 'vitest';
import { turn } from '../../core/angles.ts';
import { between, digest, next, pick, randomOf } from '../../core/random.ts';
import { distances } from '../../core/distance.ts';
import { Steps } from '../../core/steps.ts';

describe('chance', () => {
  it('gives the same row for the same seed, and goes on from a kept state', () => {
    const r = randomOf(7), row = Array.from({ length: 5 }, () => next(r)), kept = { ...r }, on = next(r);
    const again = randomOf(7); expect(Array.from({ length: 5 }, () => next(again))).toEqual(row); expect(next(kept)).toBe(on);
    // Fixed: another row would change every match that was played with a seed.
    const fixed = randomOf(1); expect(Array.from({ length: 6 }, () => next(fixed))).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522, 0.9810509674716741, 0.9683778982143849, 0.281103502959013]);
  });
  it('stays within its bounds', () => { const r = randomOf(3); for (let n = 0; n < 1000; n++) { const b = between(r, -2, 3), p = pick(r, 4); expect(b >= -2 && b < 3).toBe(true); expect([0, 1, 2, 3]).toContain(p); } });
  it('does not pick from nothing', () => { for (const count of [0, -1, NaN]) expect(() => pick(randomOf(1), count)).toThrow(RangeError); });
  it('has one fingerprint for equal states', () => { expect(digest({ a: [1, 2] })).toBe(digest({ a: [1, 2] })); expect(digest({ a: [1, 2] })).not.toBe(digest({ a: [2, 1] })); expect(digest('')).toHaveLength(8); });
});
describe('steps', () => {
  const count = (s: Steps) => { let n = 0; while (s.next()) n++; return n; };
  it('keeps what is left for later', () => { const s = new Steps(0.25); s.add(0.6); expect(count(s)).toBe(2); expect(s.due).toBeCloseTo(0.1); s.add(0.2); expect(count(s)).toBe(1); });
  it('does not catch up more than it may', () => { const s = new Steps(1 / 64, 0.25); s.add(60); expect(count(s)).toBe(16); });
  it('refuses steps and times that would never end', () => {
    for (const size of [0, -1, NaN]) expect(() => new Steps(size)).toThrow(RangeError);
    const s = new Steps(0.25); for (const time of [NaN, Infinity]) expect(() => s.add(time)).toThrow(RangeError); s.add(0.3); expect(count(s)).toBe(1);
  });
});
describe('angles', () => { it('go the short way round', () => { expect(turn(1.5 * Math.PI)).toBeCloseTo(-0.5 * Math.PI); expect(turn(-7)).toBeCloseTo(2 * Math.PI - 7); expect(turn(0.3)).toBeCloseTo(0.3); }); });

describe('distances on a grid', () => {
  it('finds the nearest marked point of every other one', () => {
    const W = 37, H = 29, r = randomOf(5), marks = Array.from({ length: 9 }, () => [Math.floor(between(r, 0, W)), Math.floor(between(r, 0, H))] as const), far = distances(W, H, (i, j) => marks.some(([a, b]) => a === i && b === j));
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const real = Math.min(...marks.map(([a, b]) => Math.hypot(a - i, b - j))); expect(far[j * W + i]!).toBeGreaterThanOrEqual(real - 1e-4); expect(far[j * W + i]!).toBeLessThan(real + 0.3); }
  });
});
