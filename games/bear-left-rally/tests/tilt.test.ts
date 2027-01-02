import { describe, expect, it } from 'vitest';
import { shaped, TiltWheel, turnedOf } from '../src/tilt.ts';

const RAD = Math.PI / 180, DT = 1 / 60;
/** What a phone reports that stands on its side (`side` 1: turned left from upright, -1: right), turned `right` degrees like a wheel, and leaning `back` degrees from standing. */
function held(side: 1 | -1, right: number, back: number) {
  const left = (side * 90 - right) * RAD, firm = Math.cos(back * RAD), x = Math.sin(left) * firm, y = Math.cos(left) * firm, z = Math.sin(back * RAD);
  // "Up" in the axes of the phone is (-cos b sin g, sin b, cos b cos g), with g between -90 and 90.
  const gamma = z === 0 ? (x > 0 ? -90 : 90) * RAD : Math.atan(-x / z), cos = Math.abs(Math.cos(gamma)) > 1e-9 ? z / Math.cos(gamma) : -x / Math.sin(gamma); return [Math.atan2(y, cos) / RAD, gamma / RAD] as const;
}
const steady = (w: TiltWheel, at: readonly [number, number], seconds = 1) => { let v = 0; for (let t = 0; t < seconds; t += DT) { w.hear(...at, t * 1000); v = w.step(DT); } return v; };
const centred = (side: 1 | -1 = 1, right = 0, back = 40) => { const w = new TiltWheel(); w.hear(...held(side, right, back), 0); w.centre(); return w; };

describe('turning the phone', () => {
  it('is known from plain cases', () => { expect(turnedOf(90, 0).left).toBeCloseTo(0); expect(turnedOf(0, -90).left).toBeCloseTo(Math.PI / 2); expect(turnedOf(0, 90).left).toBeCloseTo(-Math.PI / 2); expect(turnedOf(0, 0).firm).toBeCloseTo(0); });
  it('steers the way it is turned, on either side and however far it leans back', () => {
    for (const side of [1, -1] as const) for (const back of [0, 20, 45, 60, -15]) { const w = centred(side, 0, back), right = steady(w, held(side, 24, back)), left = steady(w, held(side, -24, back)); expect(right).toBeCloseTo(0.435, 2); expect(left).toBeCloseTo(-right, 5); }
  });
  it('does not steer when it only leans back or forth', () => { const w = centred(); for (const back of [0, 30, 60]) expect(steady(w, held(1, 0, back))).toBeCloseTo(0); });
  it('leaves the middle alone and is whole at the lock and beyond', () => { const w = centred(); expect(steady(w, held(1, 2.5, 40))).toBe(0); expect(steady(w, held(1, 45, 40))).toBeCloseTo(1, 4); expect(steady(w, held(1, 120, 40))).toBe(1); w.feel.lock = 20; expect(steady(w, held(1, 20, 40))).toBeCloseTo(1, 4); });
  it('stays whole when it is turned past upside down', () => { const w = centred(); for (let a = 0; a <= 205; a += 5) steady(w, held(1, a, 40), 0.05); expect(steady(w, held(1, 200, 40))).toBe(1); expect(steady(w, held(1, 0, 40))).toBe(0); });
  it('takes as straight ahead how it is held, within reason', () => { const w = centred(1, 12); expect(steady(w, held(1, 12, 40))).toBe(0); expect(steady(w, held(1, 36, 40))).toBeCloseTo(0.435, 2); expect(steady(centred(1, 50), held(1, 20, 40))).toBeCloseTo(0, 5); });
  it('finds the middle again after it was turned over', () => { const w = centred(1); steady(w, held(-1, 0, 40)); w.centre(); expect(w.step(DT)).toBe(0); expect(steady(w, held(-1, 24, 40))).toBeCloseTo(0.435, 2); });
  it('lets go when it lies flat, where the turn means nothing', () => { const w = centred(); steady(w, held(1, 40, 40)); w.hear(1, -2, 0); expect(w.flat).toBe(true); expect(steady(w, [1, -2])).toBe(0); });
  it('smooths by time, not by pictures', () => { const a = centred(), b = centred(); a.hear(...held(1, 40, 40), 0); b.hear(...held(1, 40, 40), 0); let x = 0, y = 0; for (let n = 0; n < 2; n++) x = a.step(1 / 30); for (let n = 0; n < 8; n++) y = b.step(1 / 120); expect(x).toBeCloseTo(y, 6); expect(x).toBeGreaterThan(0.5); expect(x).toBeLessThan(0.86); });
  it('does not count an empty sample', () => { const w = new TiltWheel(); expect(w.hear(null, null, 5)).toBe(false); expect(w.heard).toBe(-Infinity); expect(w.hear(10, -60, 5)).toBe(true); expect(w.heard).toBe(5); });
});
it('a shaped share keeps its sign and its ends', () => { expect([-2, -1, 0, 0.05, 1, 3].map((v) => shaped(v, 0.06, 1.3))).toEqual([-1, -1, 0, 0, 1, 1]); });
