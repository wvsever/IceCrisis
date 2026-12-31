import { describe, expect, it } from 'vitest';
import { FIBER_OPTICS as c, fiberAzimuth } from '../src/rendering/shaders/fiber-optics';

describe('AR-04 fiber radial response', () => {
  it('distinguishes reflection and transmission about the same fiber axis', () => {
    const same = fiberAzimuth(0, 0, 1, 0), opposite = fiberAzimuth(0, 0, -1, 0);
    expect(same.reflection).toBeCloseTo(1);
    expect(opposite.reflection).toBeCloseTo(c.reflectionFloor);
    expect(same.transmission).toBeCloseTo(c.transmissionFloor);
    expect(opposite.transmission).toBeCloseTo(1);
    expect(opposite.internal).toBeCloseTo(c.internalFloor);
  });
  it('is symmetric on light/view swap and fiber-axis reversal', () => {
    for (const a of [-0.9, -0.5, 0, 0.5, 0.9]) for (const b of [-0.9, 0, 0.9]) {
      const lv = a * b + Math.sqrt((1 - a * a) * (1 - b * b)) * 0.3;
      expect(fiberAzimuth(a, b, lv, 0.4)).toEqual(fiberAzimuth(b, a, lv, 0.4));
      expect(fiberAzimuth(a, b, lv, 0.4)).toEqual(fiberAzimuth(-a, -b, lv, 0.4));
    }
  });
  it('fades undefined azimuth at axial directions and averages contrast with distance', () => {
    expect(fiberAzimuth(1, 0, 0, 0)).toEqual({ reflection: 1, transmission: 1, internal: 1 });
    const close = fiberAzimuth(0, 0, -1, 0), far = fiberAzimuth(0, 0, -1, 1);
    expect(far.reflection).toBeGreaterThan(close.reflection);
    expect(far.reflection).toBeLessThan(1);
    for (const a of [0.99, 0.9999, 1]) expect(fiberAzimuth(a, 0, 0, 0).reflection).toBeGreaterThan(0.7);
  });
  it('bounds finite directional factors and direct lobe reserve over the angular domain', () => {
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) for (const phi of [0, Math.PI / 2, Math.PI]) {
      const a = i / 10 - 1, b = j / 10 - 1;
      const lv = a * b + Math.sqrt(Math.max(0, (1 - a * a) * (1 - b * b))) * Math.cos(phi);
      const f = fiberAzimuth(a, b, lv, 0.5);
      for (const value of Object.values(f)) {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
    expect(c.wetMaximum + c.secondary).toBeLessThan(1);
    expect(c.dryGuard).toBeGreaterThan(c.dryUnder);
  });
});
