import { centre, depth, floeOf, gap, nearby, type Field, type Floe } from './floes.ts';
import { encode, type Walker } from './walker.ts';

/** Ice that does not shrink keeps its neighbours, but for the swell, so they are looked up once for each list of ice. Measured at rest: the moment of looking may not make a difference. */
const known = new WeakMap<Floe[], Map<number, { to: Floe; width: number }[]>>();
function around(field: Field) {
  let all = known.get(field.floes); if (all) return all;
  const rest = { ...field, sway: 0, spread: 0 }; all = new Map(field.floes.map((f) => [f.id, []]));
  field.floes.forEach((a, n) => { for (const b of field.floes.slice(n + 1)) if (nearby(rest, a, b, 0, 10)) { const { width } = gap(rest, a, b, 0); all.get(a.id)!.push({ to: b, width }); all.get(b.id)!.push({ to: a, width }); } });
  known.set(field.floes, all); return all;
}
/** The best way from one piece of ice to another, for ice that keeps its size. `cost` gives the price of a gap of this width, or Infinity when it cannot be crossed. */
export function route(field: Field, from: number, cost: (width: number, to: Floe) => number, done: (f: Floe) => boolean): number[] | null {
  const near = around(field), price = new Map<number, number>([[from, 0]]), back = new Map<number, number>(), closed = new Set<number>();
  for (;;) {
    let at: Floe | null = null, least = Infinity;
    // In the order of the ice, so the same state always gives the same way.
    for (const f of field.floes) { const p = price.get(f.id); if (p !== undefined && p < least && !closed.has(f.id)) { least = p; at = f; } }
    if (!at) return null;
    if (done(at)) { const way = [at.id]; while (back.has(way[0]!)) way.unshift(back.get(way[0]!)!); return way; }
    closed.add(at.id);
    for (const { to, width } of near.get(at.id)!) {
      if (closed.has(to.id)) continue;
      const c = least + cost(width, to);
      if (c < (price.get(to.id) ?? Infinity)) { price.set(to.id, c); back.set(to.id, at.id); }
    }
  }
}

/** The key that takes a bear towards a place in the world, and lets it stand once it is within `near` metres. */
export function towards(w: Walker, x: number, z: number, near = 0.4, slow = false, jump = false): number {
  const dx = x - w.x, dz = z - w.z;
  return Math.hypot(dx, dz) < near ? encode({ jump }) : encode({ heading: Math.atan2(dx, dz), walk: slow, jump });
}
/** The key that takes a bear from the ice it stands on to other ice: a run towards the narrowest place, and a jump at the edge. */
export function cross(w: Walker, field: Field, to: Floe, tick: number): number {
  const c = centre(field, to, tick), from = floeOf(field, w.on);
  if (w.mode === 'ground' && from && from !== to) {
    const g = gap(field, from, to, tick), a = centre(field, from, tick), lead = Math.min(1.3, to.r * to.scale * 0.6), l = Math.hypot(c.x - g.bx, c.z - g.bz) || 1;
    const x = g.bx + ((c.x - g.bx) / l) * lead, z = g.bz + ((c.z - g.bz) / l) * lead, dx = x - w.x, dz = z - w.z, far = Math.hypot(dx, dz) || 1;
    // The edge ahead, a step from here.
    const ahead = depth(from, w.x + (dx / far) * 0.45 - a.x, w.z + (dz / far) * 0.45 - a.z).d;
    // Lined up with the narrow place first, when that is far off to the side.
    if (Math.hypot(g.ax - w.x, g.az - w.z) > 5 && far > g.width + 6) { const m = Math.hypot(a.x - g.ax, a.z - g.az) || 1; return towards(w, g.ax + ((a.x - g.ax) / m) * 2.5, g.az + ((a.z - g.az) / m) * 2.5, 0.2); }
    return towards(w, x, z, 0, false, ahead < 0 && g.width > 0.2 && w.vx * dx + w.vz * dz > 0);
  }
  if (w.mode === 'swim') { // To the nearest place on its sides, a little away from the corners, and there straight at it.
    let bx = c.x, bz = c.z, nx = 0, nz = 0, best = Infinity; const s = to.shape, k = to.scale;
    for (let n = 0, m = s.length - 2; n < s.length; m = n, n += 2) {
      const ax = c.x + s[m]! * k, az = c.z + s[m + 1]! * k, ex = (s[n]! - s[m]!) * k, ez = (s[n + 1]! - s[m + 1]!) * k, l = Math.hypot(ex, ez), rim = Math.min(0.5, 1.4 / (l || 1));
      const t = Math.max(rim, Math.min(1 - rim, ((w.x - ax) * ex + (w.z - az) * ez) / (l * l || 1))), x = ax + ex * t, z = az + ez * t, d = Math.hypot(x - w.x, z - w.z);
      if (d < best) { best = d; bx = x; bz = z; nx = -ez / l; nz = ex / l; }
    }
    return towards(w, bx + nx * 0.6, bz + nz * 0.6, 0);
  }
  return towards(w, c.x, c.z, 0.5);
}
/** The nearest ice to someone in the water, by the distance to its edge. */
export function shoreOf(field: Field, x: number, z: number, tick: number, fit: (f: Floe) => boolean = () => true): Floe | null {
  let best: Floe | null = null, least = Infinity;
  for (const f of field.floes) { if (!fit(f)) continue; const c = centre(field, f, tick), d = -depth(f, x - c.x, z - c.z).d; if (d < least) { least = d; best = f; } }
  return best;
}
