import { describe, expect, it } from 'vitest';
import { emissionCount, nextParticleSeed, particleCapacity } from '../../effects/swarm-input.ts';

describe('GPU particle admission', () => {
  it('uses the actual backend capacity before the first emission', () => {
    expect(particleCapacity(1024, 256, false)).toBe(1024);
    expect(particleCapacity(1024, 256, true)).toBe(256);
    expect(emissionCount(600, particleCapacity(1024, 256, true))).toBe(256);
  });
  it('rejects invalid pool sizes', () => {
    for (const n of [0, -1, 0.5, NaN, Infinity, 2 ** 31]) expect(() => particleCapacity(n, 1, false)).toThrow(RangeError);
    expect(() => particleCapacity(8, 9, true)).toThrow(RangeError);
  });
  it('bounds integer emission and ignores invalid input', () => {
    expect(emissionCount(10.9, 20)).toBe(10);
    expect(emissionCount(20, 3)).toBe(3);
    for (const n of [0, -1, NaN, Infinity, 0.5]) expect(emissionCount(n, 5)).toBe(0);
    for (const n of [0, -1, NaN, Infinity, 1.5]) expect(emissionCount(5, n)).toBe(0);
  });
  it('produces repeatable, distinct batch salts in the uint31 range', () => {
    const run = (seed: number) => Array.from({ length: 64 }, () => seed = nextParticleSeed(seed));
    const salts = run(1024);
    expect(salts).toEqual(run(1024));
    expect(salts).not.toEqual(run(256));
    expect(new Set(salts).size).toBe(salts.length);
    expect(salts.every(n => Number.isInteger(n) && n >= 0 && n < 2 ** 31)).toBe(true);
  });
});
