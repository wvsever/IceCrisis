import { describe, expect, it } from 'vitest';
import { landShapes } from '../../land/snow-shape.ts';
import { groundOf } from '../../sim/ground.ts';

/** How high the land stands against the sun along one line of light: what the edge of its shadow follows. */
describe('the shadow of a snow bank', () => {
  const sun = { x: 0.8, y: 0.16, z: 0.35 }, level = Math.hypot(sun.x, sun.z), sx = sun.x / level, sz = sun.z / level, climb = sun.y / level;
  // A bank that runs across the grid at an angle.
  const across = (x: number, z: number) => (x - 30) * 0.88 - (z - 30) * 0.47, ground = groundOf({ x: 0, z: 0, w: 60, h: 60 }, 1, (x, z) => { const d = across(x, z); return 1.6 * Math.exp(-d * d / 5); });
  /** The highest of the mesh against the sun, on lines of light `v` metres apart; `moved`: with its points where they stand for the shadow. */
  const edge = (moved: boolean) => landShapes(ground, sun).reduce((top, g) => {
    const p = g.getAttribute('position'), c = g.getAttribute('brow'), index = g.getIndex()!;
    const spot = (n: number) => { const t = moved ? c.getX(n) : 0, x = p.getX(n) + sx * t, z = p.getZ(n) + sz * t, y = moved ? c.getY(n) : p.getY(n); return { v: x * -sz + z * sx, near: Math.abs(across(x, z)) < 5, f: y - climb * (x * sx + z * sz) }; };
    for (let n = 0; n < index.count; n += 3) for (let k = 0; k < 3; k++) {
      const a = spot(index.getX(n + k)), b = spot(index.getX(n + (k + 1) % 3)), lo = Math.min(a.v, b.v), hi = Math.max(a.v, b.v);
      if (!a.near || !b.near) continue;
      for (let i = Math.ceil(lo / 0.1); i * 0.1 <= hi; i++) { const s = hi - lo < 1e-6 ? 0 : (i * 0.1 - a.v) / (b.v - a.v); top.set(i, Math.max(top.get(i) ?? -Infinity, a.f + (b.f - a.f) * s)); }
    }
    return top;
  }, new Map<number, number>());
  /** The same of the smooth ground. */
  const real = (i: number) => { let top = -Infinity; for (let u = 0; u < 80; u += 0.02) { const x = u * sx - i * 0.1 * sz, z = u * sz + i * 0.1 * sx; if (Math.abs(across(x, z)) < 4) top = Math.max(top, ground.height(x, z) - climb * u); } return top; };
  const worst = (moved: boolean) => { const top = edge(moved); let most = 0; for (let i = 60; i <= 180; i += 3) most = Math.max(most, Math.abs(top.get(i)! - real(i)) / climb); return most; };
  it('has an edge without teeth, though the bank crosses the grid', () => {
    const [before, after] = [worst(false), worst(true)]; expect(before).toBeGreaterThan(0.15); expect(after).toBeLessThan(0.04);
  });
  it('has no more triangles than two for each square', () => { expect(landShapes(ground, sun).reduce((n, g) => n + g.getIndex()!.count / 3, 0)).toBe(60 * 60 * 2); });
});
