import { describe, expect, it } from 'vitest';
import { FJELL } from '../src/sim/fjell.ts';
import { around, BOARDS, CRAGS, free, GATE, HANGS, HOLDS, HOLES, inland, LIES, MARKERS, NET, POWER, SIZES, SPOTS } from '../src/view/snow/plan.ts';
import { stopper } from '../src/view/snow/trail-rocks.ts';

const { bank, LENGTH, OBSTACLES, pointAt, snow } = FJELL, name = (p: { thing: string; x: number; z: number }) => `${p.thing} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;

describe('what stands along the Fjell Trail', () => {
  it('leaves the trail clear', () => {
    for (const p of SPOTS) for (const q of around(p, 0, 4)) expect(inland(q.x, q.z), name(p)).toBeGreaterThan(3.95);
    for (const [x, z] of [...POWER, ...HOLES]) expect(inland(x, z), `${x}, ${z}`).toBeGreaterThan(1);
    for (const { x, z } of [...BOARDS, ...MARKERS]) expect(inland(x, z)).toBeGreaterThan(0);
    for (const side of [1, -1]) expect(GATE, 'gate').toBeGreaterThan(bank(0, side).edge + 0.8); expect(NET).toBeGreaterThan(0);
  });
  it('does not stand in something else', () => {
    SPOTS.forEach((p, n) => SPOTS.forEach((o, k) => {
      if (k <= n) return; const [w, f, b] = SIZES[o.thing], c = Math.cos(o.turn), s = Math.sin(o.turn);
      for (const q of around(p, 0, 6)) { const dx = q.x - o.x, dz = q.z - o.z, u = dx * c - dz * s, v = dx * s + dz * c; expect(Math.abs(u) < w && v < f && v > -b, `${name(p)} in ${name(o)}`).toBe(false); }
    }));
    for (const [x, z] of [...POWER, ...HOLES]) expect(free(x, z, 0.3), `${x}, ${z}`).toBe(true);
  });
  it('stands on ground that its footing can take', () => {
    for (const p of SPOTS) {
      const g = snow.at(p.x, p.z), lies = LIES.has(p.thing), here = snow.height(p.x, p.z), h = around(p, 0, 4).map((q) => snow.height(q.x, q.z) - (lies ? here + g.dx * (q.x - p.x) + g.dz * (q.z - p.z) : 0));
      expect(lies ? Math.max(...h.map(Math.abs)) : Math.max(...h) - Math.min(...h), name(p)).toBeLessThanOrEqual(HOLDS[p.thing]!);
    }
  });
  it('has outcrops only beside the trail', () => { for (const [part, side, off] of CRAGS) { const s = part * LENGTH, p = pointAt(s, side * (bank(s, side).edge + off)); expect(inland(p.x, p.z), `${part}`).toBeGreaterThan(3.5); } });
  it('shows the stones that stop a scooter as large as they are', () => {
    OBSTACLES.forEach((o, n) => {
      const high = o.high - snow.height(o.x, o.z), p = stopper(n, o.radius, high).attributes.position!; let far = 0, top = 0;
      for (let i = 0; i < p.count; i++) { far = Math.max(far, Math.hypot(p.getX(i), p.getZ(i))); top = Math.max(top, p.getY(i)); }
      expect(far).toBeCloseTo(o.radius, 3); expect(top).toBeCloseTo(high, 3);
    });
  });
  it('hangs lines so high that a scooter jumps under them', () => {
    for (const { tops, knots, feet } of HANGS()) {
      for (const [x, , z] of feet) expect(inland(x, z)).toBeGreaterThan(0);
      const line = [tops[0], ...knots, tops[1]].sort((a, b) => a[0] - b[0] || a[2] - b[2]);
      for (let k = 1; k < line.length; k++) for (let t = 0; t <= 1; t += 0.1) { const a = line[k - 1]!, b = line[k]!, x = a[0]! + (b[0]! - a[0]!) * t, z = a[2]! + (b[2]! - a[2]!) * t; if (inland(x, z) < 0) expect(a[1]! + (b[1]! - a[1]!) * t - snow.height(x, z)).toBeGreaterThan(4.45); }
    }
  });
});
