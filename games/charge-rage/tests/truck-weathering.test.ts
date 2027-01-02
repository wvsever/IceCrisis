import { describe, expect, it } from 'vitest';
import { bodySnow, wheelSnow, PAINT_FINISH, BODY_SNOW_MASK } from '../src/view/truck-weathering.ts';

describe('pickup weathering material domains', () => {
  it('keeps tyre tread accumulation separate from body splash', () => {
    expect(bodySnow('tyre')).toBe(0);
    expect(bodySnow('rim')).toBe(0);
    expect(bodySnow('trim')).toBeGreaterThan(0);
    expect(wheelSnow('trim')).toBeUndefined();
    expect(wheelSnow('tyre')!.amount).toBeGreaterThan(wheelSnow('rim')!.amount);
  });
  it('protects the hub and inner spokes, and bounds the shader transitions', () => {
    for (const material of ['tyre', 'rim', 'steel', 'metal']) {
      const p = wheelSnow(material)!;
      expect(p.start).toBeGreaterThan(0.4);
      expect(p.full).toBeGreaterThan(p.start);
      expect(p.full).toBeLessThanOrEqual(1);
      expect(p.amount).toBeGreaterThan(0);
      expect(p.amount).toBeLessThanOrEqual(1);
    }
    for (const material of ['chrome', 'screen', 'lamp', 'constructor', 'unknown']) {
      expect(wheelSnow(material)).toBeUndefined();
      expect(bodySnow(material)).toBe(0);
    }
  });
});

describe('pickup paint finish', () => {
  it('uses a smooth clearcoat over a rougher colour layer', () => {
    expect(PAINT_FINISH.clearcoat).toBeGreaterThan(0);
    expect(PAINT_FINISH.clearcoat).toBeLessThanOrEqual(1);
    expect(PAINT_FINISH.clearcoatRoughness).toBeLessThan(PAINT_FINISH.baseRoughness);
    expect(PAINT_FINISH.contaminatedRoughness).toBeGreaterThan(PAINT_FINISH.baseRoughness);
    expect(PAINT_FINISH.contaminatedRoughness).toBeLessThanOrEqual(1);
  });
  it('sets a bounded accumulation envelope with a weaker settled layer', () => {
    expect(BODY_SNOW_MASK.fullCoverage).toBeGreaterThan(0);
    expect(BODY_SNOW_MASK.settled).toBeLessThan(BODY_SNOW_MASK.fullCoverage);
    expect(BODY_SNOW_MASK.settled + BODY_SNOW_MASK.fresh).toBeGreaterThan(BODY_SNOW_MASK.fullCoverage);
    expect(BODY_SNOW_MASK.sill + BODY_SNOW_MASK.rear + BODY_SNOW_MASK.settled + BODY_SNOW_MASK.fresh).toBeLessThanOrEqual(1);
  });
});
