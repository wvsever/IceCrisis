import { describe, expect, it } from 'vitest';
import { SEA_MIST, seaMistOpacity } from '../src/rendering/shaders/sea-mist';

describe('AR-07 analytic marine mist', () => {
  it('is symmetric and has a continuous horizontal limit', () => {
    expect(seaMistOpacity(100, 2, 20)).toBeCloseTo(seaMistOpacity(100, 20, 2), 14);
    const horizontal = seaMistOpacity(100, 5, 5);
    expect(horizontal).toBeCloseTo(SEA_MIST.maxOpacity * (1 - Math.exp(-Math.exp(-1))), 14);
    expect(seaMistOpacity(100, 5 - 1e-6, 5 + 1e-6)).toBeCloseTo(horizontal, 12);
    expect(seaMistOpacity(100, 5 - 0.0249, 5 + 0.0249))
      .toBeCloseTo(seaMistOpacity(100, 5 - 0.0251, 5 + 0.0251), 6);
  });

  it('agrees with deterministic numerical integration for sloping paths', () => {
    for (const [a, b] of [[0, 40], [2, 10], [10, 2], [15, 15], [2, 2.01]] as const) {
      let mean = 0;
      const n = 10000;
      for (let i = 0; i < n; i++) mean += Math.exp(-(a + (b - a) * (i + 0.5) / n) / SEA_MIST.scaleHeight) / n;
      const expected = SEA_MIST.maxOpacity * (1 - Math.exp(-160 * mean / SEA_MIST.extinctionLength));
      expect(seaMistOpacity(160, a, b)).toBeCloseTo(expected, 6);
    }
  });

  it('is bounded, stronger near water, and weak at gameplay distances', () => {
    expect(seaMistOpacity(0, 0, 0)).toBe(0);
    expect(seaMistOpacity(-1, 0, 0)).toBe(0);
    expect(seaMistOpacity(20, -1, -2)).toBe(seaMistOpacity(20, 0, 0));
    expect(seaMistOpacity(20, 0, 0)).toBeLessThan(0.05);
    expect(seaMistOpacity(100, 0, 0)).toBeGreaterThan(seaMistOpacity(20, 0, 0));
    expect(seaMistOpacity(100, 0, 0)).toBeGreaterThan(seaMistOpacity(100, 20, 20));
    expect(seaMistOpacity(1e6, 0, 0)).toBeLessThanOrEqual(SEA_MIST.maxOpacity);
  });
});
