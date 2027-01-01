import { describe, expect, it } from 'vitest';
import { forwardScatter, skyScatter } from './plain.ts';

describe('calibrated atmospheric lobes', () => {
  it('preserves the forward peak and removes the aerosol lobe behind the light', () => {
    for (const g of [0.35, 0.65]) {
      expect(forwardScatter(1, g)).toBeCloseTo(1, 10);
      expect(forwardScatter(0, g)).toBe(0);
      expect(forwardScatter(-1, g)).toBe(0);
      let previous = 0;
      for (let i = 0; i <= 1000; i++) {
        const value = forwardScatter(i / 1000, g);
        expect(value).toBeGreaterThanOrEqual(previous);
        expect(value).toBeLessThanOrEqual(1);
        previous = value;
      }
    }
    expect(forwardScatter(0.8, 0.65)).toBeLessThan(forwardScatter(0.8, 0.35));
  });
  it('keeps sky shine bounded and preserves its authored peak at all elevations', () => {
    for (let j = 0; j <= 10; j++) {
      const h = j / 10;
      expect(skyScatter(1, h)).toBeCloseTo(1, 10);
      expect(skyScatter(-1, h)).toBeCloseTo(h * 0.18, 10);
      for (let i = 0; i <= 100; i++) {
        const v = skyScatter(i / 50 - 1, h);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});
