/** An open road from a start to a finish, drawn through a few points. Distances `s` run along its middle, in metres; `side` is metres to the right of it. */
export interface RoadPoint { x: number; z: number; /** The way the road goes here, one long. */ tx: number; tz: number }
export interface RoadPlace { s: number; side: number; /** Metres to the nearest point of the middle; before the start and after the finish that is more than `side`. */ far: number; tx: number; tz: number }
export interface Road {
  readonly length: number; /** Metres between two points of the line. */ readonly step: number; readonly line: readonly RoadPoint[];
  pointAt(s: number, side?: number): RoadPoint;
  /** How sharply it bends, 1 / radius, above zero to the right. */ bend(s: number): number;
  /** The nearest place on the whole road, or with `near` only within `reach` metres of that distance, so nobody gets ahead where two parts of the road lie close together. */
  locate(x: number, z: number, near?: number, reach?: number): RoadPlace;
}
/** Side of the squares in which the line is looked up. */
const SQUARE = 32;
/** Points of the line in one piece. */
const PIECE = 16;
/** Pieces in one stretch. */
const STRETCH = 8;

export function roadOf(points: readonly (readonly [x: number, z: number])[], want = 2): Road {
  if (points.length < 2) throw new RangeError('A road needs two points');
  const last = points.length - 1, get = (i: number): readonly [number, number] => (i < 0 ? [2 * points[0]![0] - points[1]![0], 2 * points[0]![1] - points[1]![1]] : i > last ? [2 * points[last]![0] - points[last - 1]![0], 2 * points[last]![1] - points[last - 1]![1]] : points[i]!);
  const fine: [number, number][] = [], along = [0], PARTS = 64;
  for (let k = 0; k <= last * PARTS; k++) {
    const i = Math.min(last - 1, Math.floor(k / PARTS)), u = k / PARTS - i, p = [get(i - 1), get(i), get(i + 1), get(i + 2)] as const, on = (a: 0 | 1) => 0.5 * (2 * p[1][a] + (p[2][a] - p[0][a]) * u + (2 * p[0][a] - 5 * p[1][a] + 4 * p[2][a] - p[3][a]) * u * u + (3 * p[1][a] - p[0][a] - 3 * p[2][a] + p[3][a]) * u * u * u);
    fine.push([on(0), on(1)]); if (k) along.push(along[k - 1]! + Math.hypot(fine[k]![0] - fine[k - 1]![0], fine[k]![1] - fine[k - 1]![1]));
  }
  const length = along.at(-1)!, N = Math.max(2, Math.round(length / want)), step = length / N, at: [number, number][] = [];
  for (let n = 0, k = 0; n <= N; n++) { const s = Math.min(length, n * step); while (k < along.length - 2 && along[k + 1]! < s) k++; const u = (s - along[k]!) / (along[k + 1]! - along[k]!); at.push([fine[k]![0] + (fine[k + 1]![0] - fine[k]![0]) * u, fine[k]![1] + (fine[k + 1]![1] - fine[k]![1]) * u]); }
  const line = at.map(([x, z], n): RoadPoint => { const a = at[Math.max(0, n - 1)]!, b = at[Math.min(N, n + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { x, z, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l }; });
  const bends = line.map((_, n) => { const a = line[Math.max(0, n - 2)]!, b = line[Math.min(N, n + 2)]!; return Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) / ((Math.min(N, n + 2) - Math.max(0, n - 2)) * step); });
  const where = (s: number) => { const f = Math.max(0, Math.min(N, s / step)), i = Math.min(N - 1, Math.floor(f)); return [i, f - i] as const; };

  /** The line again as plain numbers, and the points in every square: those of square q are `inside[first[q]]` up to `inside[first[q + 1]]`. This is asked many times in every step of the physics. */
  const xs = Float64Array.from(line, (p) => p.x), zs = Float64Array.from(line, (p) => p.z), square = (v: number) => Math.floor(v / SQUARE);
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity; for (const { x, z } of line) { i0 = Math.min(i0, square(x)); i1 = Math.max(i1, square(x)); j0 = Math.min(j0, square(z)); j1 = Math.max(j1, square(z)); }
  const wide = i1 - i0 + 1, first = new Int32Array(wide * (j1 - j0 + 1) + 1), inside = new Int32Array(line.length), squareOf = (n: number) => (square(zs[n]!) - j0) * wide + square(xs[n]!) - i0;
  for (let n = 0; n <= N; n++) first[squareOf(n) + 1]!++;
  for (let q = 1; q < first.length; q++) first[q]! += first[q - 1]!;
  { const next = first.slice(); for (let n = 0; n <= N; n++) inside[next[squareOf(n)]!++] = n; }
  /** The middle and the reach of every run of `many` points of the line. */
  const roundOf = (many: number) => { const all = new Float64Array(Math.ceil(line.length / many) * 3); for (let g = 0; g < all.length; g += 3) { const own = line.slice((g / 3) * many, (g / 3 + 1) * many), m = own[own.length >> 1]!; all[g] = m.x; all[g + 1] = m.z; all[g + 2] = Math.max(...own.map((p) => Math.hypot(p.x - m.x, p.z - m.z))) + 1e-6; } return all; };
  const pieces = roundOf(PIECE), stretches = roundOf(PIECE * STRETCH);
  /** The answer before this one, and where it was asked. Places are asked for in runs: the four wheels of a car, the same spot for its height and for its snow. It only says how far one need look; the answer is the same without it. */
  let was = 0, wasX = NaN, wasZ = NaN;
  function nearest(x: number, z: number): number { if (x !== wasX || z !== wasZ) { const n = search(x, z); if (n < 0) return n; was = n; wasX = x; wasZ = z; } return was; }
  function search(x: number, z: number): number {
    const ci = square(x), cj = square(z); let best = -1, least = ((xs[was]! - x) ** 2 + (zs[was]! - z) ** 2) * (1 + 1e-9) + 1e-3;
    // Near the road one finds it in the squares around; nothing farther out can be nearer.
    for (let r = 0; r < 3; r++) {
      if (best >= 0 && least <= ((r - 1) * SQUARE) ** 2) return best;
      for (let j = Math.max(-r, j0 - cj), jTo = Math.min(r, j1 - cj); j <= jTo; j++) for (let i = -r; i <= r; i += Math.abs(j) === r ? 1 : Math.max(1, 2 * r)) {
        const a = ci + i, b = cj + j; if (a < i0 || a > i1) continue;
        // A square that lies farther off than the best point so far holds no nearer one.
        const dx = i > 0 ? a * SQUARE - x : i < 0 ? x - (a + 1) * SQUARE : 0, dz = j > 0 ? b * SQUARE - z : j < 0 ? z - (b + 1) * SQUARE : 0; if (dx * dx + dz * dz > least * (1 + 1e-9) + 1e-6) continue;
        const q = (b - j0) * wide + a - i0;
        for (let m = first[q]!, to = first[q + 1]!; m < to; m++) { const n = inside[m]!, d = (xs[n]! - x) ** 2 + (zs[n]! - z) ** 2; if (d < least) { least = d; best = n; } }
      }
    }
    // Far from it only those pieces are looked at that can hold a nearer point.
    for (let h = 0; h < stretches.length; h += 3) {
      const most = Math.sqrt(least) + stretches[h + 2]!; if ((stretches[h]! - x) ** 2 + (stretches[h + 1]! - z) ** 2 > most * most) continue;
      for (let g = h * STRETCH, end = Math.min(pieces.length, g + STRETCH * 3); g < end; g += 3) {
        const most = Math.sqrt(least) + pieces[g + 2]!; if ((pieces[g]! - x) ** 2 + (pieces[g + 1]! - z) ** 2 > most * most) continue;
        for (let n = (g / 3) * PIECE, to = Math.min(line.length, n + PIECE); n < to; n++) { const d = (xs[n]! - x) ** 2 + (zs[n]! - z) ** 2; if (d < least) { least = d; best = n; } }
      }
    }
    return best;
  }
  function locate(x: number, z: number, near?: number, reach = 40): RoadPlace {
    let best = -1, least = Infinity;
    if (near === undefined) best = nearest(x, z); else for (let n = Math.max(0, Math.floor((near - reach) / step)); n <= Math.min(N, Math.ceil((near + reach) / step)); n++) { const d = (xs[n]! - x) ** 2 + (zs[n]! - z) ** 2; if (d < least) { least = d; best = n; } }
    // On the two pieces that meet in this point, without steps between them.
    let found: RoadPlace = { s: 0, side: 0, far: Infinity, tx: 0, tz: 1 };
    for (let i = best - 1; i <= best; i++) {
      if (i < 0 || i >= N) continue; const a = line[i]!, b = line[i + 1]!, ex = b.x - a.x, ez = b.z - a.z, u = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez))), dx = x - a.x - ex * u, dz = z - a.z - ez * u, far = Math.hypot(dx, dz);
      if (far < found.far) { const tx = a.tx + (b.tx - a.tx) * u, tz = a.tz + (b.tz - a.tz) * u, l = Math.hypot(tx, tz), cross = dz * tx - dx * tz; found = { s: (i + u) * step, side: u > 0 && u < 1 ? (cross < 0 ? -far : far) : cross / l, far, tx: tx / l, tz: tz / l }; }
    }
    return found;
  }
  return {
    length, step, line, locate,
    pointAt(s, side = 0) { const [i, u] = where(s), a = line[i]!, b = line[i + 1]!, tx = a.tx + (b.tx - a.tx) * u, tz = a.tz + (b.tz - a.tz) * u, l = Math.hypot(tx, tz); return { x: a.x + (b.x - a.x) * u - (tz / l) * side, z: a.z + (b.z - a.z) * u + (tx / l) * side, tx: tx / l, tz: tz / l }; },
    bend(s) { const [i, u] = where(s); return bends[i]! + (bends[i + 1]! - bends[i]!) * u; },
  };
}
