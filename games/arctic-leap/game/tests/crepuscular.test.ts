import { describe, expect, it } from 'vitest';
import { float, vec3 } from 'three/tsl';
import { crepuscularFactorNode, shaftFactor, shaftFactorNode, shaftGain } from '../src/rendering/shaders/crepuscular';
import { QUALITY } from '../src/rendering/quality';

describe('AR-07.4 crepuscular scattering', () => {
  it('restricts extra work to selected quality and lighting profiles', () => {
    expect(shaftGain('golden-hour', QUALITY.low.cloudDetail)).toBe(0);
    expect(shaftGain('golden-hour', QUALITY.medium.cloudDetail)).toBeGreaterThan(0);
    expect(shaftGain('aurora', QUALITY.medium.cloudDetail)).toBe(0);
    expect(shaftGain('aurora', QUALITY.high.cloudDetail)).toBeGreaterThan(0);
    expect(shaftGain('aurora', 6)).toBeLessThan(shaftGain('golden-hour', 6));
    for (const profile of ['daylight', 'overcast', 'vpt-neutral-v1'])
      expect(shaftGain(profile, 6)).toBe(0);
    for (const detail of [NaN, Infinity, -1, 0, 2]) expect(shaftGain('golden-hour', detail)).toBe(0);
  });

  it('suppresses scattering outside the source cone, horizon and direct disc', () => {
    for (const mu of [-1, 0, 0.82, 0.9995, 1]) expect(shaftFactor(mu, 0.2, 1, 1, 1)).toBe(0);
    expect(shaftFactor(0.98, 0, 1, 1, 1)).toBe(0);
    expect(shaftFactor(0.98, 0.1, 1, 1, 1)).toBe(1);
    expect(shaftFactor(0.98, 0.1, 0, 1, 1)).toBe(0);
    expect(shaftFactor(0.98, 0.1, 1, 0, 1)).toBe(0);
    expect(shaftFactor(0.98, 0.1, 1, 1, 0)).toBe(0);
    expect(shaftFactor(0.98, 0.1, 0.5, 0.5, 0.5)).toBeCloseTo(0.125, 14);
    expect(shaftFactor(0.98, 0.1, 2, 2, 2)).toBe(1);
  });

  it('is continuous at all envelope edges and bounded', () => {
    for (const edge of [0.82, 0.96, 0.995, 0.9995])
      expect(Math.abs(shaftFactor(edge - 1e-7, 0.2, 1, 1, 1) -
        shaftFactor(edge + 1e-7, 0.2, 1, 1, 1))).toBeLessThan(1e-6);
    for (let i = 0; i <= 2000; i++) {
      const value = shaftFactor(i / 1000 - 1, 0.08, 0.8, 0.7, 0.9);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(shaftFactorNode(float(0.98), float(0.2), float(1), float(1), float(1))).toBeTruthy();
    expect(crepuscularFactorNode(vec3(0.2, 0, 0.98), vec3(0, 0, 1), float(1), float(1))).toBeTruthy();
  });
});
