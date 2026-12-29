import { expect, test } from 'vitest';
import { RIPPLE_BANDS, RIPPLE_COUNTS, rippleSlopeAt, rippleFootprintWeight, RIPPLE_FILTER_START, RIPPLE_FILTER_END } from '../src/rendering/ocean-ripples';
import { createOceanWaveMaterial } from '../src/rendering/ocean-wave-material';
import { waterSurfaceAt } from '../src/rendering/water-surface';

test('directional gravity-capillary bands are bounded, ordered and quality nested', () => {
  expect(Object.values(RIPPLE_COUNTS)).toEqual([3, 6, 9]);
  let previous = 0;
  for (const w of RIPPLE_BANDS) {
    const k = Math.hypot(w.kx, w.kz);
    expect(k).toBeGreaterThan(previous);
    expect(w.omega ** 2).toBeCloseTo(9.81 * k + 0.000075 * k ** 3, 8);
    previous = k;
  }
  for (const quality of ['low', 'medium', 'high'] as const) {
    const bound = RIPPLE_BANDS.slice(0, RIPPLE_COUNTS[quality]).reduce((s, w) => s + w.amplitude * Math.hypot(w.kx, w.kz), 0);
    for (let i = 0; i < 200; i++) {
      const args = [i * 0.17, i * -0.32, i / 60, i * 0.1] as const;
      const a = rippleSlopeAt(...args, quality);
      expect(a).toEqual(rippleSlopeAt(...args, quality));
      expect(Math.hypot(a.sx, a.sz)).toBeLessThanOrEqual(bound + 1e-12);
    }
    expect(rippleSlopeAt(3, 2, 1, 100, quality)).toEqual({ sx: 0, sz: 0 });
  }
});

test('near detail varies with time and quality, and the distance cutoff is continuous', () => {
  expect(rippleSlopeAt(3, 2, 1, 2, 'low')).not.toEqual(rippleSlopeAt(3, 2, 1, 2, 'high'));
  expect(rippleSlopeAt(3, 2, 1, 2, 'high')).not.toEqual(rippleSlopeAt(3, 2, 1.1, 2, 'high'));
  const a = rippleSlopeAt(3, 2, 1, 55 - 0.001, 'high');
  expect(Math.hypot(a.sx, a.sz)).toBeLessThan(1e-8);
});

test('quality-specific node materials are isolated from the authoritative cosmetic swell', () => {
  const h = waterSurfaceAt(3, 2, 1, 0, 0);
  for (const quality of ['low', 'medium', 'high'] as const) {
    const owner = createOceanWaveMaterial(quality);
    try {
      expect(owner.material.colorNode).toBeTruthy();
      owner.setTime(1);
      expect(waterSurfaceAt(3, 2, 1, 0, 0)).toBe(h);
    } finally { owner.material.dispose(); }
  }
});

test('phase-footprint filter preserves resolved slopes and removes undersampled bands', () => {
  expect(rippleFootprintWeight(0, 0)).toBe(1);
  expect(rippleFootprintWeight(RIPPLE_FILTER_START, 0)).toBe(1);
  expect(rippleFootprintWeight(0, RIPPLE_FILTER_END)).toBe(0);
  expect(rippleFootprintWeight(-100, 100)).toBe(0);
  const mid = (RIPPLE_FILTER_START + RIPPLE_FILTER_END) / 2;
  expect(rippleFootprintWeight(mid, 0)).toBeCloseTo(0.5, 12);
  expect(rippleFootprintWeight(-mid / 2, mid / 2)).toBeCloseTo(0.5, 12);
  let previous = 1;
  for (let i = 0; i <= 100; i++) {
    const weight = rippleFootprintWeight(i * Math.PI / 100, 0);
    expect(weight).toBeLessThanOrEqual(previous);
    expect(weight).toBeGreaterThanOrEqual(0);
    previous = weight;
  }
});

test('screen-space gradients preserve resolved detail and suppress high-frequency slopes', () => {
  const args = [3, 2, 1, 2, 'high'] as const;
  const full = rippleSlopeAt(...args);
  expect(rippleSlopeAt(...args, { dx: [0, 0], dy: [0, 0] })).toEqual(full);
  expect(rippleSlopeAt(...args, { dx: [0.001, 0], dy: [0, 0.001] })).toEqual(full);
  expect(rippleSlopeAt(...args, { dx: [10, 0], dy: [0, 10] })).toEqual({ sx: 0, sz: 0 });
  const a = rippleSlopeAt(...args, { dx: [0.05, 0], dy: [0, 0.05] });
  expect(a).not.toEqual(full);
  expect(a).toEqual(rippleSlopeAt(...args, { dx: [-0.05, 0], dy: [0, -0.05] }));
  expect(Number.isFinite(a.sx) && Number.isFinite(a.sz)).toBe(true);
});
