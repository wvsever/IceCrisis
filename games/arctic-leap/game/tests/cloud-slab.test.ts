import { describe, expect, it } from 'vitest';
import { float, vec3 } from 'three/tsl';
import { CLOUD_SLAB, cloudSlabCoverageNode, cloudSlabOpacity, cloudSlabOpacityNode, cloudSlabSamples, cloudSlabSteps } from '../src/rendering/shaders/cloud-slab';
import { QUALITY } from '../src/rendering/quality';

describe('AR-07.3 bounded volumetric cloud approximation', () => {
  it('selects only bounded overcast medium/high quadrature', () => {
    expect(cloudSlabSteps('overcast', QUALITY.low.cloudDetail)).toBe(0);
    expect(cloudSlabSteps('overcast', QUALITY.medium.cloudDetail)).toBe(3);
    expect(cloudSlabSteps('overcast', QUALITY.high.cloudDetail)).toBe(4);
    expect(cloudSlabSteps('overcast', 1000)).toBe(4);
    for (const profile of ['daylight', 'golden-hour', 'aurora', 'vpt-neutral-v1'])
      expect(cloudSlabSteps(profile, 6)).toBe(0);
    for (const detail of [NaN, Infinity, -1, 0]) expect(cloudSlabSteps('overcast', detail)).toBe(0);
  });

  it('uses symmetric interior midpoint samples with normalized positive weights', () => {
    for (const steps of [3, 4]) {
      const samples = cloudSlabSamples(steps);
      const total = samples.reduce((sum, sample) => sum + sample.weight, 0);
      expect(samples).toHaveLength(steps);
      let weightedHeight = 0;
      samples.forEach(({ height, weight }, i) => {
        expect(height).toBeGreaterThan(0);
        expect(height).toBeLessThan(1);
        expect(weight).toBeGreaterThan(0);
        expect(weight).toBeCloseTo(samples[steps - i - 1]!.weight, 14);
        weightedHeight += height * weight / total;
      });
      expect(weightedHeight).toBeCloseTo(0.5, 14);
    }
    expect(() => cloudSlabSamples(0)).toThrow();
    expect(() => cloudSlabSamples(1000)).toThrow();
  });

  it('bounds path extinction, preserves zero density and strength, and keeps grazing paths thicker', () => {
    expect(cloudSlabOpacity(0, 0.4, 1, 1)).toBe(0);
    expect(cloudSlabOpacity(1, 0.4, 0, 1)).toBe(0);
    expect(cloudSlabOpacity(1, 0.4, 1, 0)).toBe(0);
    expect(cloudSlabOpacity(1, 0.4, 1, 1)).toBeCloseTo(1 - Math.exp(-CLOUD_SLAB.extinction), 14);
    expect(cloudSlabOpacity(0.5, 0.1, 1, 1)).toBeGreaterThan(cloudSlabOpacity(0.5, 0.7, 1, 1));
    expect(cloudSlabOpacity(2, 0, 2, 2)).toBeLessThan(1);
    expect(cloudSlabOpacity(0.5, 0.4, 1, 0.5)).toBeLessThan(cloudSlabOpacity(0.5, 0.4, 1, 1));
    expect(cloudSlabCoverageNode(vec3(0, 0.4, 0.9165), float(0.4), 3)).toBeTruthy();
    expect(cloudSlabOpacityNode(float(1), float(0.4), float(1), float(1))).toBeTruthy();
  });
});
