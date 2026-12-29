import { describe, expect, test } from 'vitest';
import { snowDetailFade, snowReflectance, terrainReflectance } from '../src/rendering/panorama-snow';

describe('VQ-06 distant snow reflectance', () => {
  test('fine details vanish before they are undersampled', () => {
    expect(snowDetailFade(0, 74)).toBe(1);
    expect(snowDetailFade(0.25 / 74, 74)).toBeCloseTo(1);
    expect(snowDetailFade(0.375 / 74, 74)).toBeCloseTo(0.5);
    expect(snowDetailFade(0.5 / 74, 74)).toBeCloseTo(0);
    expect(snowDetailFade(0.02, 74)).toBe(0);
    expect(snowDetailFade(0.01, 24)).toBeGreaterThan(snowDetailFade(0.01, 74));
    const fades = Array.from({ length: 20 }, (_, i) => snowDetailFade(i / 1000, 74));
    expect(fades.every((fade, i) => i === 0 || fade <= fades[i - 1]!)).toBe(true);
  });

  test('powder is brighter than compacted snow; firn stays bounded', () => {
    const powder = snowReflectance(0, 0, 1);
    expect(powder).toBe(1);
    expect(snowReflectance(1, 0, 1)).toBeLessThan(powder);
    expect(snowReflectance(0, 1, 1)).toBeLessThan(powder);
    expect(snowReflectance(0, 0, 0)).toBeLessThan(powder);
    for (const compact of [-1, 0, 0.5, 1, 2]) for (const firn of [0, 0.5, 1]) for (const deposit of [0, 0.5, 1]) {
      const value = snowReflectance(compact, firn, deposit);
      expect(value).toBeGreaterThanOrEqual(0.87);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  test('complete snow coverage removes rock variation and partial coverage blends continuously', () => {
    expect(terrainReflectance(0.1, 0.9, 1, 0.2, 0.9)).toBeCloseTo(0.81);
    expect(terrainReflectance(0.1, 0.9, 1, 1.8, 0.9)).toBeCloseTo(0.81);
    expect(terrainReflectance(0.1, 0.9, 0, 0.5, 0.9)).toBeCloseTo(0.05);
    expect(terrainReflectance(0.1, 0.9, 0.5, 0.5, 0.9)).toBeCloseTo(0.43);
    expect(terrainReflectance(0.1, 0.9, 2, 1, 2)).toBe(1);
  });
});
