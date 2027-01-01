import { describe, expect, it } from 'vitest';
import { CLOSE_FIBRES, drawGuideFibres, fineFibres, guideFibreGeometry } from '../../creatures/guide-fibres.ts';

describe('PRG-08.03 guide-instanced child fibres', () => {
  it('keeps the original central ribbon as the exact index prefix', () => {
    const g = guideFibreGeometry(51200, true), p = g.getAttribute('position'), i = g.index!;
    expect(p.count).toBe(21);
    expect(i.count).toBe(45);
    expect(g.instanceCount).toBe(0);
    for (let k = 0; k < i.count; k++) {
      expect(p.getZ(i.getX(k))).toBe(k < 15 ? 0 : k < 30 ? -1 : 1);
    }
    expect(g.getAttribute('guideIndex').count).toBe(51200);
    expect(g.getAttribute('guideIndex').getX(51199)).toBe(51199);
    expect(drawGuideFibres(g, 51200, true, true)).toBe(51200 * CLOSE_FIBRES);
    expect(g.instanceCount).toBe(51200);
    expect(g.drawRange.count).toBe(45);
    expect(drawGuideFibres(g, 512, true, false)).toBe(512);
    expect(g.instanceCount).toBe(512);
    expect(g.drawRange.count).toBe(15);
    expect(() => drawGuideFibres(g, 51201, true, false)).toThrow();
    g.dispose();
  });
  it('preserves the smaller remote-animal topology and never reads unposed guides', () => {
    const g = guideFibreGeometry(19200, false);
    expect(g.getAttribute('position').count).toBe(5);
    expect(g.index!.count).toBe(9);
    expect(drawGuideFibres(g, 19200, false, false)).toBe(19200);
    expect(() => drawGuideFibres(g, 19200, false, true)).toThrow();
    expect(drawGuideFibres(g, 0, false, false)).toBe(0);
    expect(g.instanceCount).toBe(0);
    g.dispose();
  });
  it('uses hysteresis for close geometry and respects the explicit off switch', () => {
    expect(fineFibres(2, false, true, true)).toBe(true);
    expect(fineFibres(2.8, false, true, true)).toBe(false);
    expect(fineFibres(2.8, true, true, true)).toBe(true);
    expect(fineFibres(3.2, true, true, true)).toBe(false);
    expect(fineFibres(1, true, false, true)).toBe(false);
    expect(fineFibres(1, true, true, false)).toBe(false);
    expect(fineFibres(NaN, true, true, true)).toBe(false);
  });
});
