import { describe, expect, it } from 'vitest';
import { centre, depth, makeFloe, TOP, type Field, type Floe } from '../../sim/floes.ts';
import { ADULT, encode, LEAP, makeRoom, newWalker, walk, type Walker } from '../../sim/walker.ts';

const square = (id: number, x: number, z: number, half: number): Floe => makeFloe(id, [x - half, z - half, x + half, z - half, x + half, z + half, x - half, z + half])!;
const field = (...floes: Floe[]): Field => ({ floes, rev: 1, nextId: 99, sway: 0, spread: 0 });
const north = encode({ heading: 0 }), leap = encode({ heading: 0, jump: true });
const go = (w: Walker, f: Field, ticks: number, key: (n: number) => number) => { for (let n = 1; n <= ticks; n++) walk(w, ADULT, key(n), f, n); };

/** Movement on, over and beside the ice. */
export const walking = () => describe('walking', () => {
  it('runs, stops, and falls off the edge into the water', () => {
    const f = field(square(1, 0, 0, 5)), w = newWalker(0, 0, 0, 1); go(w, f, 30, () => north); expect(w.z).toBeGreaterThan(1.5); go(w, f, 30, () => 0); expect(Math.abs(w.vz)).toBeLessThan(0.01); expect(w.y).toBe(TOP);
    go(w, f, 120, () => north); expect(w.mode).toBe('swim'); expect(depth(f.floes[0]!, w.x, w.z).d).toBeLessThanOrEqual(-ADULT.reach + 0.01);
  });
  it('clears a gap as wide as the rules say with a run, and not one much wider', () => {
    for (const [gap, mode] of [[LEAP, 'ground'], [LEAP + 1.6, 'swim']] as const) {
      const f = field(square(1, 0, 0, 5), square(2, 0, 10 + gap, 5)), w = newWalker(0, -3, 0, 1); let jumped = false, wet = false;
      go(w, f, 220, () => { wet ||= w.mode === 'swim'; if (w.z > 4.7) jumped = true; return jumped ? leap : north; }); expect(wet ? 'swim' : 'ground').toBe(mode); expect(w.z).toBeGreaterThan(5 + gap - 0.6);
    }
  });
  it('still jumps just after the edge, or when the ice goes, but only once and not much later', () => {
    const over = (late: number) => { const f = field(square(1, 0, 0, 5)), w = newWalker(0, -3, 0, 1); let off = 0, top = -9; go(w, f, 200, () => { if (w.mode === 'air' && !off) off = 1; else if (off) off++; top = Math.max(top, w.y); return off >= late ? leap : north; }); return top; };
    expect(over(3)).toBeGreaterThan(TOP + 0.7); expect(over(3)).toBeLessThan(TOP + 1.1); expect(over(14)).toBeLessThan(TOP + 0.01);
    const f = field(square(1, 0, 0, 5)), w = newWalker(0, 0, 0, 1); go(w, f, 20, () => 0); f.floes = []; walk(w, ADULT, 0, f, 21); expect(w.mode).toBe('air'); walk(w, ADULT, leap, f, 22); expect(w.vy).toBeGreaterThan(0);
  });
  it('climbs out at an edge, at a corner, and in a channel narrower than a bear', () => {
    for (const [x, z, f] of [[0, -8, field(square(1, 0, 0, 5))], [4.9, -5.6, field(square(1, 0, 0, 5))], [0, -5.4, field(square(1, 0, 0, 5), square(2, 0, -10.8, 5))]] as const) { const w = { ...newWalker(x, z, 0, 0), mode: 'swim' as const, y: -0.42 }; go(w, f, 300, () => encode({ heading: Math.atan2(-w.x * 0.2, -w.z) })); expect([w.mode, w.on]).toEqual(['ground', 1]); }
  });
  it('is carried by the ice, and stays on the half it stands on', () => {
    const f: Field = { ...field(square(1, 0, 0, 5)), sway: 1 }, w = newWalker(centre(f, square(1, 0, 0, 5), 0).x, centre(f, square(1, 0, 0, 5), 0).z, 0, 1); go(w, f, 600, () => 0); const c = centre(f, f.floes[0]!, 600); expect(w.x).toBeCloseTo(c.x, 6); expect(w.z).toBeCloseTo(c.z, 6);
    f.floes = [square(3, 0, -2.6, 2.3), square(4, 0, 2.6, 2.3)].map((o) => ({ ...o })); w.x += 0; w.z = centre(f, f.floes[1]!, 601).z; walk(w, ADULT, 0, f, 601); expect([w.mode, w.on]).toEqual(['ground', 4]);
  });
  it('goes around a hummock', () => { const f: Field = { ...field(square(1, 0, 0, 12)), rocks: [{ x: 0, z: 0, r: 2 }] }, w = newWalker(0.05, -7, 0, 1); go(w, f, 240, () => { expect(Math.hypot(w.x, w.z)).toBeGreaterThan(2.4); return north; }); expect(w.z).toBeGreaterThan(3); });
  it('never lets a bear push another off the ice', () => {
    const f = field(square(1, 0, 0, 5)), still = newWalker(0, 4.8, 0, 1), pushy = newWalker(0, 4, 0, 1); for (let n = 1; n < 200; n++) { walk(still, ADULT, 0, f, n); walk(pushy, ADULT, north, f, n); makeRoom([still, pushy], [0, north], f, n); } expect([still.x, still.z]).toEqual([0, 4.8]); expect(still.mode).toBe('ground');
    const a = newWalker(1, 1, 0, 1), b = newWalker(1, 1, 0, 1); for (let n = 1; n < 400; n++) makeRoom([a, b], [0, 0], f, n); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1);
  });
});
