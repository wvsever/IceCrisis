import { describe, expect, it } from 'vitest';
import { DAYLIGHT_EXTINCTION, daylightHazeFactor, daylightHazeNode } from '../src/rendering/shaders/atmosphere';
import { airAmount } from '../src/rendering/shaders/surface';
import { DAYLIGHT_EXTINCTION as oldScale, daylightHazeFactor as oldFactor, daylightHazeNode as oldNode } from '../src/rendering/webgpu-lighting';

describe('WG-03 shared atmospheric haze contract', () => {
  it('keeps the existing public entry points as aliases of one implementation', () => {
    expect(airAmount).toBe(daylightHazeNode);
    expect(oldNode).toBe(daylightHazeNode);
    expect(oldScale).toBe(DAYLIGHT_EXTINCTION);
    expect(oldFactor).toBe(daylightHazeFactor);
    expect(DAYLIGHT_EXTINCTION).toEqual({ distance: 430, exponent: 1.35 });
    expect(Object.isFrozen(DAYLIGHT_EXTINCTION)).toBe(true);
  });

  it('matches the frozen pre-consolidation analytic reference across signed and far depths', () => {
    for (const depth of [-100, -1, 0, 0.0001, 1, 20, 100, 430, 860, 2000, 100000]) {
      const expected = 1 - Math.exp(-Math.pow(Math.max(depth, 0) / 430, 1.35));
      expect(daylightHazeFactor(depth)).toBeCloseTo(expected, 14);
    }
    expect(daylightHazeFactor(430)).toBeCloseTo(1 - Math.exp(-1), 14);
    expect(daylightHazeFactor(100)).toBeGreaterThan(0);
    expect(daylightHazeFactor(860)).toBeGreaterThan(daylightHazeFactor(430));
  });
});
