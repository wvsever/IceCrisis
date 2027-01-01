import { describe, expect, it } from 'vitest';
import { snowPopulation, validateSnowCapacity } from '../../effects/snow-population.ts';

const most = { falls: 60000, grains: 26000, streams: 3600 };
describe('analytical snow population', () => {
  it('preserves the clear-day and full-storm populations', () => {
    expect(snowPopulation(0, 1, most)).toEqual({ storm: 0, falls: 900, grains: 3120, streams: 432, glitter: true });
    expect(snowPopulation(1, 1, most)).toEqual({ storm: 1, ...most, glitter: false });
    expect(snowPopulation(0.32, 1, most).glitter).toBe(false);
  });
  it('keeps all draws within their allocated capacity', () => {
    for (const storm of [-1, 0, 0.1, 0.5, 1, 2]) for (const quality of [-1, 0, 0.01, 0.5, 1, 10]) {
      const n = snowPopulation(storm, quality, most);
      for (const key of ['falls', 'grains', 'streams'] as const) {
        expect(Number.isInteger(n[key])).toBe(true);
        expect(n[key]).toBeGreaterThanOrEqual(0);
        expect(n[key]).toBeLessThanOrEqual(most[key]);
      }
    }
    expect(snowPopulation(2, 10, most)).toEqual(snowPopulation(1, 1, most));
  });
  it('disables every population at zero quality and refuses nonfinite controls', () => {
    expect(snowPopulation(0, 0, most)).toEqual({ storm: 0, falls: 0, grains: 0, streams: 0, glitter: false });
    for (const n of [NaN, Infinity, -Infinity]) {
      expect(() => snowPopulation(n, 1, most)).toThrow(RangeError);
      expect(() => snowPopulation(0, n, most)).toThrow(RangeError);
    }
  });
  it('rejects invalid allocation counts before creating GPU resources', () => {
    expect(() => validateSnowCapacity(60000, 26000, 3600)).not.toThrow();
    for (const n of [0, -1, 0.5, NaN, Infinity, 2 ** 31]) expect(() => validateSnowCapacity(1, n, 1)).toThrow(RangeError);
  });
});
