import { expect, test } from 'vitest';
import { swellAt } from '../src/rendering/ocean';
import { waterSurfaceAt, SWELL_FADE, WATER_SURFACE_GLSL } from '../src/rendering/water-surface';

test('the swell stays below the lip of the ice and moves without jumps', () => {
  let highest = 0;
  for (let i = 0; i < 4000; i++) {
    const x = (i * 7.31) % 60, z = (i * 3.77) % 90, t = i * 0.13, height = swellAt(x, z, t);
    highest = Math.max(highest, Math.abs(height));
    expect(Math.abs(swellAt(x, z, t + 1 / 60) - height)).toBeLessThan(0.006);
  }
  expect(highest).toBeGreaterThan(0.05);
  expect(highest).toBeLessThan(0.18);
});

test('cosmetic water height uses the same world phase and distance attenuation as the ocean', () => {
  for (let i = 0; i < 250; i++) {
    const x = i * 0.17, z = -i * 0.11, time = i * 0.19;
    const h = swellAt(x, z, time);
    expect(waterSurfaceAt(x, z, time, x, z)).toBeCloseTo(h, 12);
    expect(waterSurfaceAt(x, z, time, x + 20, z)).toBeCloseTo(h * Math.exp(-20 * SWELL_FADE), 12);
    expect(Math.abs(waterSurfaceAt(x, z, time, x + 100, z))).toBeLessThanOrEqual(Math.abs(h));
  }
  expect(WATER_SURFACE_GLSL).toContain('swell(p, h, slope)');
});
