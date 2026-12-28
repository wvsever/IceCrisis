import { expect, test } from 'vitest';
import { RIPPLE_BANDS, RIPPLE_COUNTS, rippleSlopeAt } from '../src/rendering/ocean-ripples';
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
