import { expect, test } from 'vitest';
import { SWELL_COMPONENTS, swellAt, waterSurfaceAt, SWELL_FADE } from '../src/rendering/water-surface';
import { createOceanWaveMaterial } from '../src/rendering/ocean-wave-material';

test('shared spectrum preserves the six directional deep-water waves and the ice lip bound', () => {
  expect(SWELL_COMPONENTS).toHaveLength(6);
  expect(SWELL_COMPONENTS.reduce((sum, wave) => sum + wave.amplitude, 0)).toBeCloseTo(0.13, 12);
  for (const wave of SWELL_COMPONENTS) {
    expect(wave.omega ** 2).toBeCloseTo(9.81 * Math.hypot(wave.kx, wave.kz), 10);
  }
  for (let i = 0; i < 180; i++) {
    const x = i * 0.31, z = -i * 0.43, t = i / 60;
    const expected = SWELL_COMPONENTS.reduce((sum, w) => sum + w.amplitude * Math.sin(w.kx * x + w.kz * z - w.omega * t), 0);
    expect(swellAt(x, z, t)).toBeCloseTo(expected, 12);
    expect(Math.abs(expected)).toBeLessThanOrEqual(0.13);
  }
});

test('faded analytical gradient agrees with finite differences of the shared surface', () => {
  const eps = 0.0001;
  for (let i = 1; i < 100; i++) {
    const x = i * 0.31, z = -i * 0.43, t = i / 60, ox = 1, oz = 2;
    const dx = x - ox, dz = z - oz, r = Math.hypot(dx, dz), fade = Math.exp(-r * SWELL_FADE);
    const h = swellAt(x, z, t);
    let sx = 0, sz = 0;
    for (const w of SWELL_COMPONENTS) {
      const g = w.amplitude * Math.cos(w.kx * x + w.kz * z - w.omega * t);
      sx += g * w.kx; sz += g * w.kz;
    }
    const surface = (a: number, b: number) => waterSurfaceAt(a, b, t, ox, oz);
    expect((surface(x + eps, z) - surface(x - eps, z)) / (2 * eps)).toBeCloseTo(fade * (sx - h * SWELL_FADE * dx / r), 7);
    expect((surface(x, z + eps) - surface(x, z - eps)) / (2 * eps)).toBeCloseTo(fade * (sz - h * SWELL_FADE * dz / r), 7);
  }
});

test('TSL wave material constructs independent node graphs without allocating a renderer', () => {
  const a = createOceanWaveMaterial(), b = createOceanWaveMaterial();
  try {
    expect(a.material).not.toBe(b.material);
    expect(a.material.positionNode).toBeTruthy();
    expect(a.material.colorNode).toBeTruthy();
    a.setTime(2); b.setTime(0); a.setTime(0);
  } finally { a.material.dispose(); b.material.dispose(); }
});
