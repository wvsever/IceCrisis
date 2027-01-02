/** Axis-aligned solids: the whole world collides as boxes. Metres; Y up. */
export type V3 = [number, number, number];
export interface Box {
  min: V3;
  max: V3;
  /** What it is made of, for drawing. */
  kind: 'ice' | 'platform' | 'floe' | 'steel' | 'container' | 'cage' | 'gate' | 'cracked' | 'crumble' | 'block' | 'hull' | 'belt' | 'piston' | 'quay' | 'hull-part' | 'house' | 'land';
  id?: string;
  /** The thing in the harbour that it is a part of. */
  of?: string;
  /** False while broken, melted or opened. */
  on: boolean;
  /** Movement since the previous step; whoever stands on it moves along. */
  delta?: V3;
  /** A running belt: metres per second for whoever stands on it. */
  belt?: V3;
}

export const box = (kind: Box['kind'], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, id?: string): Box =>
  ({ kind, min: [x0, y0, z0], max: [x1, y1, z1], on: true, ...(id ? { id } : {}) });

export const overlaps = (b: Box, min: V3, max: V3) =>
  b.on && min[0] < b.max[0] && max[0] > b.min[0] && min[1] < b.max[1] && max[1] > b.min[1] && min[2] < b.max[2] && max[2] > b.min[2];

export const contains = (min: V3, max: V3, p: V3) =>
  p[0] >= min[0] && p[0] <= max[0] && p[1] >= min[1] && p[1] <= max[1] && p[2] >= min[2] && p[2] <= max[2];

/** One step in building the glacier: add ice, or carve a room out of it. Later steps win. */
export interface Op { add: boolean; min: V3; max: V3 }
export const carve = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Op => ({ add: false, min: [x0, y0, z0], max: [x1, y1, z1] });
export const add = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Op => ({ add: true, min: [x0, y0, z0], max: [x1, y1, z1] });

/** A solid described on an uneven grid whose lines are the edges of all operations. */
export interface Mass { lines: [number[], number[], number[]]; solid(i: number, j: number, k: number): boolean }

export function build(ops: readonly Op[]): Mass {
  const lines = [0, 1, 2].map((axis) => [...new Set(ops.flatMap((o) => [o.min[axis]!, o.max[axis]!]))].sort((a, b) => a - b)) as Mass['lines'];
  const [nx, ny, nz] = lines.map((l) => l.length - 1) as V3;
  const cells = new Uint8Array(nx * ny * nz);
  for (const o of ops) {
    const from = o.min.map((v, a) => lines[a]!.indexOf(v)), to = o.max.map((v, a) => lines[a]!.indexOf(v));
    for (let k = from[2]!; k < to[2]!; k++) for (let j = from[1]!; j < to[1]!; j++) for (let i = from[0]!; i < to[0]!; i++) cells[i + nx * (j + ny * k)] = o.add ? 1 : 0;
  }
  return { lines, solid: (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && cells[i + nx * (j + ny * k)] === 1 };
}

/** Covers the mass with few boxes. */
export function toBoxes(mass: Mass, kind: Box['kind'] = 'ice'): Box[] {
  const [xs, ys, zs] = mass.lines, nx = xs.length - 1, ny = ys.length - 1, nz = zs.length - 1;
  const done = new Uint8Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const free = (i: number, j: number, k: number) => mass.solid(i, j, k) && !done[at(i, j, k)];
  const out: Box[] = [];
  for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    if (!free(i, j, k)) continue;
    let i1 = i + 1, k1 = k + 1, j1 = j + 1;
    while (i1 < nx && free(i1, j, k)) i1++;
    const row = (jj: number, kk: number) => { for (let ii = i; ii < i1; ii++) if (!free(ii, jj, kk)) return false; return true; };
    while (k1 < nz && row(j, k1)) k1++;
    const layer = (jj: number) => { for (let kk = k; kk < k1; kk++) if (!row(jj, kk)) return false; return true; };
    while (j1 < ny && layer(j1)) j1++;
    for (let jj = j; jj < j1; jj++) for (let kk = k; kk < k1; kk++) for (let ii = i; ii < i1; ii++) done[at(ii, jj, kk)] = 1;
    out.push(box(kind, xs[i]!, xs[i1]!, ys[j]!, ys[j1]!, zs[k]!, zs[k1]!));
  }
  return out;
}

/** Distance along a ray to the first solid, at most `far`. */
export function raycast(boxes: readonly Box[], from: V3, dir: V3, far: number, pad = 0): number {
  let best = far;
  for (const b of boxes) {
    if (!b.on) continue;
    let near = 0, end = best;
    for (let a = 0; a < 3; a++) {
      const lo = b.min[a]! - pad, hi = b.max[a]! + pad, o = from[a]!, d = dir[a]!;
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { near = Infinity; break; } continue; }
      const t0 = (lo - o) / d, t1 = (hi - o) / d;
      near = Math.max(near, Math.min(t0, t1));
      end = Math.min(end, Math.max(t0, t1));
    }
    if (near <= end && near < best) best = near;
  }
  return best;
}
