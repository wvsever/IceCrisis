import { describe, expect, it } from 'vitest';
import { DRL_REGION, lampOutput } from '../src/view/truck-optics.ts';

describe('pickup optical response', () => {
  it('distinguishes day running strips from recessed projectors', () => {
    const day = lampOutput(0), night = lampOutput(1);
    expect(day.drl).toBeGreaterThan(day.projector);
    expect(night.projector).toBeGreaterThan(night.drl);
    expect(night.projector).toBeCloseTo(2.9);
    expect(lampOutput(0.5).projector).toBeGreaterThan(day.projector);
    expect(lampOutput(0.5).projector).toBeLessThan(night.projector);
  });
  it('bounds invalid illumination and uses ascending local-space transitions', () => {
    expect(lampOutput(-1)).toEqual(lampOutput(0));
    expect(lampOutput(2)).toEqual(lampOutput(1));
    expect(lampOutput(NaN)).toEqual(lampOutput(0));
    for (const [low, high] of Object.values(DRL_REGION)) expect(high).toBeGreaterThan(low);
    // Producer's front bracket at z=2.476; recessed projector bulb is behind z=2.46.
    expect(DRL_REGION.z[1]).toBeLessThan(2.476);
    expect(DRL_REGION.z[0]).toBeGreaterThan(2.44);
  });
});
