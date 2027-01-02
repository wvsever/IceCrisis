import { describe, expect, it } from 'vitest';
import { bodySnow, wheelSnow } from '../src/view/truck-weathering.ts';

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
