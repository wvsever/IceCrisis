import { describe, expect, test } from 'vitest';
import { pastsOf, snowPatterns } from '../src/rendering/snow-pattern';

describe('snow on the floes', () => {
  test('neighbouring floes never have the same past, and every kind comes by in the first five', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const pasts = pastsOf(seed, 12);
      expect(pasts).toHaveLength(12);
      expect(new Set(pasts.slice(0, 5)).size).toBe(5);
      for (let i = 1; i < pasts.length; i++) expect(pasts[i]).not.toBe(pasts[i - 1]);
    }
    expect(pastsOf(7, 10)).toEqual(pastsOf(7, 10));
  });

  test('the past of a floe stays within bounds', () => {
    for (let seed = 1; seed <= 50; seed++) for (const { past } of snowPatterns(seed, 10))
      for (const v of past.toArray()) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    // Bare in broad lanes or not at all: one small patch would look like a hole.
    for (let seed = 1; seed <= 50; seed++) for (const { past } of snowPatterns(seed, 10)) expect(past.x === 0 || past.x > 0.8).toBe(true);
  });

});
