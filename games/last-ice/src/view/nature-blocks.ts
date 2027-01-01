/** Walls of cracked ice: blocks with flat breaks that fit together, each cut back a little differently. They never stand out past the boxes of the rules. */
import { BufferAttribute, BufferGeometry } from 'three';
import type { V3 } from '../sim/solid';

/** A box of ice and which of its sides can be seen: -X, +X and -Z. */
export interface Face { min: V3; max: V3; sides: readonly ('left' | 'right' | 'front')[] }
type Plane = readonly [number, number, number, number];
const dot = (p: Plane, v: V3) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2] - p[3];
const unit = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const through = (n: V3, at: V3): Plane => [...n, n[0] * at[0] + n[1] * at[1] + n[2] * at[2]];
const dice = (a: number, b: number, c: number, d: number) => { let n = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b) ^ Math.imul(c, 0xc2b2ae35) ^ Math.imul(d + 1, 0x27d4eb2f); n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };

/** What is left of a solid with flat sides behind a plane. */
function cut(solid: V3[][], p: Plane): V3[][] {
  const out: V3[][] = [], rim: V3[] = []; let whole = true;
  for (const f of solid) {
    const kept: V3[] = []; f.forEach((a, n) => { const b = f[(n + 1) % f.length]!, da = dot(p, a), db = dot(p, b); if (da <= 0) kept.push(a); else whole = false; if (da <= 0 !== db <= 0) { const t = da / (da - db), c: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; kept.push(c); rim.push(c); } });
    if (kept.length > 2) out.push(kept);
  }
  if (whole || rim.length < 3) return out;
  const m = rim.reduce<V3>((s, v) => [s[0] + v[0] / rim.length, s[1] + v[1] / rim.length, s[2] + v[2] / rim.length], [0, 0, 0]), u = unit(...(Math.abs(p[1]) < 0.9 ? [p[2], 0, -p[0]] : [0, -p[2], p[1]]) as V3), w: V3 = [p[1] * u[2] - p[2] * u[1], p[2] * u[0] - p[0] * u[2], p[0] * u[1] - p[1] * u[0]];
  const way = (v: V3) => { const d: V3 = [v[0] - m[0], v[1] - m[1], v[2] - m[2]]; return Math.atan2(d[0] * w[0] + d[1] * w[1] + d[2] * w[2], d[0] * u[0] + d[1] * u[1] + d[2] * u[2]); };
  rim.sort((a, b) => way(a) - way(b)); const cap = rim.filter((v, n) => { const q = rim[(n + 1) % rim.length]!; return Math.hypot(v[0] - q[0], v[1] - q[1], v[2] - q[2]) > 1e-4; }); if (cap.length > 2) out.push(cap); return out;
}
/** Ice splits into tall slabs. */
const SIZE: V3 = [1.5, 3.9, 1.3], TALL = (SIZE[0] / SIZE[1]) ** 2, OUT: Record<Face['sides'][number], V3> = { left: [-1, 0, 0], right: [1, 0, 0], front: [0, 0, -1] };
/** Square metres from which the front of a slab is broken up further. */
const LARGE = 7.4;
/** Metres behind the side of a box at which the plain surface goes on behind the blocks. */
export const DEEP = 0.8;

export function blocks(faces: readonly Face[]): BufferGeometry {
  const at: number[] = [], normal: number[] = [], air: number[] = [];
  const middle = (i: number, j: number, k: number): V3 => [(i + 0.1 + 0.8 * dice(i, j, k, 0)) * SIZE[0], (j + 0.1 + 0.8 * dice(i, j, k, 1)) * SIZE[1], (k + 0.1 + 0.8 * dice(i, j, k, 2)) * SIZE[2]];
  /** Adds a solid to the drawing. */
  const shape = (s: V3[][], outside: (v: V3) => number, sides: Face['sides'], hidden?: (n: V3, f: V3[]) => boolean) => {
    const all = s.flat(), mid = all.reduce<V3>((t, v) => [t[0] + v[0] / all.length, t[1] + v[1] / all.length, t[2] + v[2] / all.length], [0, 0, 0]);
    for (const f of s) {
      // What lies behind the plain surface is never seen.
      if (f.every((v) => outside(v) > DEEP)) continue;
      const a = f[0]!; let n: V3 = [0, 0, 0]; f.forEach((v, q) => { const w = f[(q + 1) % f.length]!; n = [n[0] + (v[1] - w[1]) * (v[2] + w[2]), n[1] + (v[2] - w[2]) * (v[0] + w[0]), n[2] + (v[0] - w[0]) * (v[1] + w[1])]; }); if (Math.hypot(...n) < 1e-4) continue; n = unit(...n);
      const turned = n[0] * (a[0] - mid[0]) + n[1] * (a[1] - mid[1]) + n[2] * (a[2] - mid[2]) < 0; if (turned) n = [-n[0], -n[1], -n[2]];
      // Nor is a side that looks into the ice, or one against a splinter that still stands.
      if (sides.every((side) => { const o = OUT[side]; return n[0] * o[0] + n[2] * o[2] < -0.5; }) || hidden?.(n, f)) continue;
      const gone = (v: V3) => Math.min(1, Math.max(0, outside(v) - 0.12) * 1.5);
      for (let q = 1; q + 1 < f.length; q++) for (const v of turned ? [a, f[q + 1]!, f[q]!] : [a, f[q]!, f[q + 1]!]) { at.push(...v); normal.push(...n); air.push(gone(v), 0, 0); }
    }
  };
  for (const { min, max, sides } of faces) {
    const from = min.map((v, a) => Math.floor(v / SIZE[a]!) - 1), to = max.map((v, a) => Math.floor(v / SIZE[a]!) + 1), [x0, y0, z0] = min, [x1, y1, z1] = max;
    const whole: V3[][] = [[[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]];
    const outside = (v: V3) => Math.min(...sides.map((s) => (s === 'left' ? v[0] - x0 : s === 'right' ? x1 - v[0] : v[2] - z0)));
    for (let i = from[0]!; i <= to[0]!; i++) for (let j = from[1]!; j <= to[1]!; j++) for (let k = from[2]!; k <= to[2]!; k++) {
      const c = middle(i, j, k), r = (n: number) => dice(i, j, k, n); let s = whole;
      // The cell that is nearest to this middle, measured so that it stands upright.
      for (let a = -2; a <= 2 && s.length; a++) for (let b = -2; b <= 2; b++) for (let d = -2; d <= 2; d++) { if (!a && !b && !d) continue; const q = middle(i + a, j + b, k + d); s = cut(s, through(unit(q[0] - c[0], (q[1] - c[1]) * TALL, q[2] - c[2]), [(c[0] + q[0]) / 2, (c[1] + q[1]) / 2, (c[2] + q[2]) / 2])); if (!s.length) break; }
      if (s.length < 4 || Math.min(...s.flat().map(outside)) > DEEP) continue;
      // Most slabs still stand flush with the ones beside them, in stretches that lean a little; the others have broken off further back, each along a plane of its own.
      const corners = s.flat(), mid = corners.reduce<V3>((t, v) => [t[0] + v[0] / corners.length, t[1] + v[1] / corners.length, t[2] + v[2] / corners.length], [0, 0, 0]);
      sides.forEach((side, e) => {
        const o = OUT[side], loose = r(10 + e) > 0.5, I = Math.floor((o[0] ? k : i) / 3), R = (n: number) => dice(I, e, o[0] ? i < 0 ? 1 : 2 : k, n + 200), t = loose ? (r(30 + e) - 0.5) * 0.5 : (R(0) - 0.5) * 0.14, up = loose ? (r(40 + e) - 0.3) * 0.22 : (R(1) - 0.3) * 0.08, back = loose ? 0.14 + 0.42 * r(20 + e) : 0.1 + 0.1 * R(2);
        // The plane turns around the middle of the slab, or for a stretch around the middle of that.
        const u = loose ? (o[0] ? mid[2] : mid[0]) : (I * 3 + 1.5) * (o[0] ? SIZE[2] : SIZE[0]), v = loose ? mid[1] : 3; s = cut(s, through(unit(o[0] + (o[0] ? 0 : t), up, o[2] + (o[0] ? t : 0)), side === 'left' ? [x0 + back, v, u] : side === 'right' ? [x1 - back, v, u] : [u, v, z0 + back]));
      });
      // And from some a corner is gone.
      for (let n = 0; n < 2; n++) if (s.length > 3 && r(50 + n) < 0.42) { const o = OUT[sides[Math.floor(r(60 + n) * sides.length)]!], way = unit(o[0] + (r(70 + n) - 0.5) * 2.4, (r(80 + n) - 0.4) * 1.6, o[2] + (r(90 + n) - 0.5) * (o[0] ? 2.4 : 0.4)), far = Math.max(...s.flat().map((v) => v[0] * way[0] + v[1] * way[1] + v[2] * way[2])); s = cut(s, [...way, far - 0.15 - 0.45 * r(100 + n)]); }
      // The front of the largest has crumbled: upright splinters, a few of them gone a hand deep.
      const spread = (a: number) => { const all = s.flat().map((v) => v[a]!); return Math.max(...all) - Math.min(...all); };
      const corner = (sides.includes('left') && mid[0] - x0 < 1) || (sides.includes('right') && x1 - mid[0] < 1); if (corner || spread(0) * spread(1) < LARGE) { shape(s, outside, sides); continue; }
      const [p, q, h] = [0.55, 2.6, mid[1]], seed = (a: number, b: number): [number, number] => [(a + 0.1 + 0.8 * dice(a, b, k, 130)) * p, (b + 0.1 + 0.8 * dice(a, b, k, 131)) * q], A = Math.floor(mid[0] / p), B = Math.floor(h / q);
      for (let a = A - 4; a <= A + 4; a++) for (let b = B - 4; b <= B + 4; b++) {
        const c = seed(a, b); let part = s; for (let da = -2; da <= 2 && part.length; da++) for (let db = -2; db <= 2; db++) { if (!da && !db) continue; const o = seed(a + da, b + db); part = cut(part, through(unit(o[0] - c[0], (o[1] - c[1]) * (p / q) ** 2, 0), [(c[0] + o[0]) / 2, (c[1] + o[1]) / 2, 0])); if (!part.length) break; }
        if (part.length < 4) continue; const gone = dice(a, b, k, 132);
        if (gone > 0.4) { const near = Math.min(...part.flat().map((v) => v[2])); part = cut(part, through(unit((dice(a, b, k, 133) - 0.5) * 0.7, (dice(a, b, k, 134) - 0.3) * 0.4, -1), [c[0], c[1], near + 0.05 + 0.3 * (gone - 0.4)])); }
        // Upright sides between two splinters that both stand are not drawn.
        shape(part, outside, sides, (n, f) => {
          if (gone > 0.4 || Math.abs(n[2]) > 1e-3) return false;
          const m = f.reduce<V3>((t, v) => [t[0] + v[0] / f.length, t[1] + v[1] / f.length, 0], [0, 0, 0]);
          for (let da = -2; da <= 2; da++) for (let db = -2; db <= 2; db++) { if (!da && !db) continue; const o = seed(a + da, b + db), way = unit(o[0] - c[0], (o[1] - c[1]) * (p / q) ** 2, 0); if (way[0] * n[0] + way[1] * n[1] > 0.9999 && Math.abs((m[0] - (c[0] + o[0]) / 2) * way[0] + (m[1] - (c[1] + o[1]) / 2) * way[1]) < 1e-3) return dice(a + da, b + db, k, 132) <= 0.4; }
          return false;
        });
      }
    }
  }
  const g = new BufferGeometry(), put = (name: string, list: number[]) => g.setAttribute(name, new BufferAttribute(new Float32Array(list), 3)); put('position', at); put('normal', normal); put('air', air); g.setIndex([...Array(at.length / 3).keys()]); g.name = 'blocks'; return g;
}

/** The ledges on the beach and the wall behind them, as far as it is not the broken front (see `nature-front`). Their tops stay below the snow, which keeps its edge. */
const LIP = 0.16;
export const SHORE: readonly Face[] = [
  { min: [-10, 0.7, -20], max: [-2, 3.6 - LIP, -15.5], sides: ['left', 'right', 'front'] }, { min: [0, 0.7, -20], max: [10, 6.2 - LIP, -15.5], sides: ['left', 'right', 'front'] },
  { min: [-13, 0.7, -16], max: [-10, 7.2, -14.4], sides: ['front'] }, { min: [-10, 3.4, -16], max: [-2, 7.2, -14.4], sides: ['front'] }, { min: [-2, 0.7, -16], max: [0, 7.2, -14.4], sides: ['front'] }, { min: [10, 0.7, -16], max: [13, 7.2, -14.4], sides: ['front'] },
  { min: [0, 6, -16], max: [3.9, 7.2, -14.4], sides: ['front'] }, { min: [2.3, 7.2, -16], max: [3.9, 11.4, -14.4], sides: ['front'] }, { min: [9.1, 6, -16], max: [10.7, 11.4, -14.4], sides: ['front'] }, { min: [3.9, 10.5, -16], max: [9.1, 11.4, -14.4], sides: ['front'] },
];
/** Walls that the blocks stand in front of. */
export const blocked = ([, y, z]: V3) => z < -15.5 && y > 1;
