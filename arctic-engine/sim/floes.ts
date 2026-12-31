import { between, type Random } from '../core/random.ts';

export const RATE = 60, DT = 1 / RATE;
/** Height of the ice above the water, everywhere. */
export const TOP = 0.5;

/** A piece of ice: always convex, so what holds a bear is easy to say and to draw. */
export interface Floe {
  readonly id: number;
  /** Where its middle belongs. Where it is now: `centre`. */ readonly x: number; readonly z: number;
  /** Corners around the middle, as x, z, x, z, counterclockwise seen with z up. */ readonly shape: readonly number[];
  /** Distance from the middle to the furthest corner. */ readonly r: number; readonly area: number;
  /** Does not move or break. */ readonly firm: boolean;
  /** How much is left of its width, 1 to 0. */ scale: number;
  /** Tick at which it started to crack, and at which it breaks. 0 while it is sound. */ crack: number; due: number;
}
export interface Rock { x: number; z: number; r: number }
export interface Field {
  floes: Floe[];
  /** Goes up when pieces come or go. */ rev: number; nextId: number;
  /** Metres that the swell moves the ice to and fro. */ readonly sway: number;
  /** How much further apart the ice is after each tick. */ readonly spread: number;
  /** Hummocks on firm ice that nobody walks through. */ rocks?: readonly Rock[];
}

/** Neighbours move together, so ice never runs into ice: `sway` times this is the most that a gap can change. */
const WAVE = 0.028;
export function centre(field: Field, f: Floe, tick: number): { x: number; z: number } {
  if (f.firm) return { x: f.x, z: f.z };
  const g = 1 + field.spread * Math.max(0, tick), t = tick * DT;
  return { x: f.x * g + field.sway * Math.sin(t * 0.31 + f.z * WAVE + f.x * WAVE * 0.4), z: f.z * g + field.sway * Math.sin(t * 0.23 + 1.7 + f.x * WAVE - f.z * WAVE * 0.3) };
}
/** The most that the distance between two pieces of ice can differ from the one at the start, without the spread. */
export const play = (field: Field, a: Floe, b: Floe) => a.firm && b.firm ? 0 : a.firm || b.firm ? field.sway * 1.42 : field.sway * Math.min(2.84, Math.hypot(a.x - b.x, a.z - b.z) * WAVE * 1.55);

/** How far inside the ice a point is, measured from its middle; negative is outside. Also the direction out, over the nearest edge. */
export function depth(f: Floe, lx: number, lz: number): { d: number; nx: number; nz: number } {
  const s = f.shape, k = f.scale; let d = Infinity, ox = 0, oz = 1;
  for (let n = 0, m = s.length - 2; n < s.length; m = n, n += 2) {
    const ax = s[m]! * k, az = s[m + 1]! * k, ex = s[n]! * k - ax, ez = s[n + 1]! * k - az, l = Math.hypot(ex, ez) || 1, nx = ez / l, nz = -ex / l;
    const inside = -((lx - ax) * nx + (lz - az) * nz);
    if (inside < d) { d = inside; ox = nx; oz = nz; }
  }
  return { d, nx: ox, nz: oz };
}
/** The ice under a point in the world, or null. `margin` lets paws hang over the edge. */
export function iceAt(field: Field, x: number, z: number, tick: number, margin = 0): Floe | null {
  let best: Floe | null = null, most = -margin;
  for (const f of field.floes) {
    const c = centre(field, f, tick), lx = x - c.x, lz = z - c.z, r = f.r * f.scale + margin;
    if (lx * lx + lz * lz > r * r) continue;
    const { d } = depth(f, lx, lz); if (d >= most) { most = d; best = f; }
  }
  return best;
}
export const floeOf = (field: Field, id: number) => field.floes.find((f) => f.id === id) ?? null;
export const areaOf = (f: Floe) => f.area * f.scale * f.scale;

export function makeFloe(id: number, corners: readonly number[], firm = false): Floe | null {
  let area = 0, x = 0, z = 0;
  for (let n = 0, m = corners.length - 2; n < corners.length; m = n, n += 2) {
    const c = corners[m]! * corners[n + 1]! - corners[n]! * corners[m + 1]!;
    area += c / 2; x += (corners[m]! + corners[n]!) * c; z += (corners[m + 1]! + corners[n + 1]!) * c;
  }
  if (corners.length < 6 || area < 0.5) return null;
  // Rounded, so the browser that gets this as text has the very same ice.
  const round = (v: number) => Math.round(v * 1000) / 1000;
  x = round(x / (6 * area)); z = round(z / (6 * area));
  const shape = corners.map((v, n) => round(v - (n % 2 ? z : x)));
  let r = 0; for (let n = 0; n < shape.length; n += 2) r = Math.max(r, Math.hypot(shape[n]!, shape[n + 1]!));
  return { id, x, z, shape, r, area: round(area), firm, scale: 1, crack: 0, due: 0 };
}
/** What is left of a convex shape on the inner side of a line: the points p with (p - a) · n <= 0. */
export function cut(corners: readonly number[], ax: number, az: number, nx: number, nz: number): number[] {
  const out: number[] = [];
  for (let n = 0, m = corners.length - 2; n < corners.length; m = n, n += 2) {
    const px = corners[m]!, pz = corners[m + 1]!, qx = corners[n]!, qz = corners[n + 1]!, p = (px - ax) * nx + (pz - az) * nz, q = (qx - ax) * nx + (qz - az) * nz;
    if ((p <= 0) !== (q <= 0)) { const t = p / (p - q); out.push(px + (qx - px) * t, pz + (qz - pz) * t); }
    if (q <= 0) out.push(qx, qz);
  }
  return out;
}
/** Drops corners that nearly coincide. */
const tidy = (c: number[]) => { const out: number[] = []; for (let n = 0; n < c.length; n += 2) { const m = out.length ? out.length - 2 : c.length - 2, from = out.length ? out : c; if (Math.hypot(c[n]! - from[m]!, c[n + 1]! - from[m + 1]!) > 0.05) out.push(c[n]!, c[n + 1]!); } return out; };

/**
 * Pack ice: every seed point gets the part of `bounds` that is nearest to it, less half a channel on each side.
 * `channel` gives the width of the water between two seeds and has to be the same both ways.
 */
export function packIce(seeds: readonly { x: number; z: number; firm?: boolean }[], bounds: readonly number[], channel: (a: number, b: number) => number, firstId = 1): (Floe | null)[] {
  return seeds.map((s, i) => {
    let c = [...bounds];
    seeds.forEach((o, j) => {
      if (i === j || c.length < 6) return;
      const dx = o.x - s.x, dz = o.z - s.z, l = Math.hypot(dx, dz); if (l > 60) return;
      const nx = dx / l, nz = dz / l, half = l / 2 - channel(i, j) / 2;
      c = cut(c, s.x + nx * half, s.z + nz * half, nx, nz);
    });
    return makeFloe(firstId + i, tidy(c), !!s.firm);
  });
}

/** Breaks a piece of ice in two, across its longest side, as a crack through its middle. What is left lies within the old piece. */
export function split(field: Field, f: Floe, random: Random, tick: number): Floe[] {
  let along = 0, most = 0;
  for (let n = 0; n < f.shape.length; n += 2) { const l = Math.hypot(f.shape[n]!, f.shape[n + 1]!); if (l > most) { most = l; along = Math.atan2(f.shape[n + 1]!, f.shape[n]!); } }
  const a = along + between(random, -0.45, 0.45), nx = Math.cos(a), nz = Math.sin(a), off = between(random, -0.12, 0.12) * most * f.scale, half = 0.45;
  const corners = f.shape.map((v, n) => v * f.scale + (n % 2 ? f.z : f.x)), at = (k: number) => [f.x + nx * (off + k), f.z + nz * (off + k)] as const;
  const [px, pz] = at(-half), [qx, qz] = at(half);
  return [cut(corners, px, pz, nx, nz), cut(corners, qx, qz, -nx, -nz)].flatMap((c) => { const child = makeFloe(field.nextId, tidy(c)); if (!child) return []; field.nextId++; return [settle(field, f, child, tick)]; });
}
/** Puts a half where it was a moment ago: the sea moves every middle a little differently, and the halves would jump apart. */
function settle(field: Field, f: Floe, child: Floe, tick: number): Floe {
  const was = centre(field, f, tick), x = was.x + child.x - f.x, z = was.z + child.z - f.z; let at = child;
  for (let n = 0; n < 8; n++) { const c = centre(field, at, tick); at = { ...at, x: at.x + x - c.x, z: at.z + z - c.z }; }
  return { ...at, x: Math.round(at.x * 1000) / 1000, z: Math.round(at.z * 1000) / 1000 };
}

/** The nearest points of two pieces of ice and the water between them. */
export interface Gap { width: number; ax: number; az: number; bx: number; bz: number }
export function gap(field: Field, a: Floe, b: Floe, tick: number): Gap {
  const p = centre(field, a, tick), q = centre(field, b, tick), best: Gap = { width: Infinity, ax: 0, az: 0, bx: 0, bz: 0 };
  const corners = (from: Floe, c: { x: number; z: number }) => from.shape.map((v, n) => v * from.scale + (n % 2 ? c.z : c.x));
  const A = corners(a, p), B = corners(b, q);
  const near = (P: number[], Q: number[], swap: boolean) => {
    for (let n = 0; n < P.length; n += 2) for (let k = 0, m = Q.length - 2; k < Q.length; m = k, k += 2) {
      const x = P[n]!, z = P[n + 1]!, ex = Q[k]! - Q[m]!, ez = Q[k + 1]! - Q[m + 1]!, t = Math.max(0, Math.min(1, ((x - Q[m]!) * ex + (z - Q[m + 1]!) * ez) / (ex * ex + ez * ez || 1)));
      const cx = Q[m]! + ex * t, cz = Q[m + 1]! + ez * t, w = Math.hypot(cx - x, cz - z);
      if (w < best.width - 1e-9) Object.assign(best, swap ? { width: w, ax: cx, az: cz, bx: x, bz: z } : { width: w, ax: x, az: z, bx: cx, bz: cz });
    }
  };
  near(A, B, false); near(B, A, true);
  // Facing sides are often almost parallel: the middle of the stretch is a better place to cross than a corner.
  return best;
}
/** Whether two pieces lie close enough to look at the gap between them at all. */
export const nearby = (field: Field, a: Floe, b: Floe, tick: number, reach: number) => { const p = centre(field, a, tick), q = centre(field, b, tick); return Math.hypot(p.x - q.x, p.z - q.z) < a.r * a.scale + b.r * b.scale + reach; };

// What goes over the line: shapes only when they change, the rest with every state.
export type PackedFloe = [id: number, x: number, z: number, r: number, area: number, firm: number, ...shape: number[]];
export const packShapes = (field: Field): PackedFloe[] => field.floes.map((f) => [f.id, f.x, f.z, f.r, f.area, f.firm ? 1 : 0, ...f.shape]);
export const packFloes = (field: Field): number[] => field.floes.flatMap((f) => [Math.round(f.scale * 1e4) / 1e4, f.crack, f.due]);
export const unpackFloes = (shapes: readonly PackedFloe[], now: readonly number[]): Floe[] => shapes.map(([id, x, z, r, area, firm, ...shape], n) => ({ id, x, z, r, area, firm: !!firm, shape, scale: now[n * 3]!, crack: now[n * 3 + 1]!, due: now[n * 3 + 2]! }));
