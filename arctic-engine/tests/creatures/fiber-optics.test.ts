import { describe, expect, it } from 'vitest';
import { FIBER_OPTICS as c, fiberAzimuth, coatFiber, packFiberCoverage } from '../../creatures/fiber-optics.ts';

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

describe('PRG-08 stable lock populations and packed coverage', () => {
  it('keeps guard locks longer than underfur proxies across all variations', () => {
    expect(coatFiber(0.819, 1).lengthScale).toBeCloseTo(coatFiber(0.82, 0).lengthScale);
    expect(coatFiber(0.81, 0)).toEqual({ guard: false, lengthScale: 0.72 });
    expect(coatFiber(0.82, 1).guard).toBe(true);
    expect(coatFiber(0.82, 1).lengthScale).toBeCloseTo(1.4);
    expect(() => coatFiber(NaN, 0)).toThrow();
  });
  it('round-trips the class and clump-edge envelope through UNORM8', () => {
    for (const guard of [false, true]) for (let i = 0; i <= 100; i++) {
      const edge = i / 100, byte = packFiberCoverage(edge, guard);
      const decoded = Math.floor(byte / 255 * 255 + 0.5), high = Math.floor(decoded / 128);
      expect(high).toBe(Number(guard));
      expect(Math.abs((decoded - high * 128) / 127 - edge)).toBeLessThanOrEqual(0.5 / 127 + 1e-10);
    }
    expect(() => packFiberCoverage(-1, false)).toThrow();
  });
});
