import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, IcosahedronGeometry, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Mass } from '../sim/solid';

/** Chance from 0 to 1 that belongs to three whole numbers. */
function dice(a: number, b: number, c: number): number { let n = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b) ^ Math.imul(c, 0xc2b2ae35); n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; }
/** Smooth noise in space, 0 to 1. */
function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), a = x - xi, b = y - yi, c = z - zi, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c), r = 1 - u;
  const near = (dice(xi, yi, zi) * r + dice(xi + 1, yi, zi) * u) * (1 - v) + (dice(xi, yi + 1, zi) * r + dice(xi + 1, yi + 1, zi) * u) * v;
  return near * (1 - w) + ((dice(xi, yi, zi + 1) * r + dice(xi + 1, yi, zi + 1) * u) * (1 - v) + (dice(xi, yi + 1, zi + 1) * r + dice(xi + 1, yi + 1, zi + 1) * u) * v) * w;
}
export const rough = (x: number, y: number, z: number) => noise(x * 0.34, y * 0.42, z * 0.34) * 0.65 + noise(x * 1.05 + 9, y * 1.1, z * 1.05) * 0.35;

/** Splits the grid lines so that no cell is wider than about `fine` where she can go. `soft` puts extra lines beside every edge of a box, so that it can be rounded. */
function refine(lines: readonly number[], from: number, to: number, fine = 1, soft = false, calm = Infinity): { at: number[]; cell: number[] } {
  const at = [lines[0]!], cell: number[] = [], put = (v: number, n: number) => { at.push(v); cell.push(n); };
  for (let n = 0; n + 1 < lines.length; n++) {
    const a = lines[n]!, b = lines[n + 1]!, near = a >= from - 1e-6 && b <= to + 1e-6, l = b - a, rim = soft && near ? l > 1.2 ? [0.09, 0.24] : l > 0.3 ? [0.09] : [] : [], inner = rim.at(-1) ?? 0;
    for (const r of rim) put(a + r, n);
    const parts = Math.max(1, Math.ceil((l - inner * 2) / (near ? a >= calm ? fine * 2.2 : fine : 3.5) - 0.01));
    for (let p = 1; p < parts; p++) put(a + inner + ((l - inner * 2) * p) / parts, n);
    for (const r of [...rim].reverse()) put(b - r, n);
    put(b, n);
  }
  return { at, cell };
}

type P3 = [number, number, number];
/** A place on the surface where something can lie or hang, and the way out of the wall there. */
export interface Spot { at: P3; out: [number, number]; /** Metres down to the floor. */ high: number }

export interface SurfaceLook {
  /** Where the grid is fine. */
  x: [number, number]; y: [number, number]; z: [number, number]; fine?: number;
  /** Above this height, and beyond this Z, the ice are drawn with fewer points. */
  calm?: [number, number];
  /** Made by people: flat, with a roof. */
  plain?: boolean;
  /** How deep walls are worn. */
  wear?: number;
  /** Names the part that a face belongs to, from a point just in front of it. Each part becomes geometry of that name. */
  part?: (p: P3) => string;
  /** Walls that nobody can touch may break away this deep; 0 where they are thin or near. Takes a point of the wall. */
  deep?: (p: P3) => number;
  /** Tops above this height are out of reach and may sink into a ragged skyline. */
  skyline?: number;
  /** Boxes that are drawn by someone else. */
  leave?: readonly { min: P3; max: P3 }[];
  /** Under water: no snow. */
  drowned?: (p: P3) => boolean;
  /** Filled with places for rubble (at the foot of walls), icicles (under edges) and small icicles (under the lip of a ledge). */
  feet?: Spot[]; eaves?: Spot[]; lips?: Spot[];
  /** Walls that step back this far, in metres, as something else stands in front of them. Floors and edges stay as they are. */
  back?: (p: P3) => number;
  /** Grooves in a wall, in metres. */
  groove?: (p: P3) => number;
}

/** Faces of a broken wall, 0 to 1: tilted planes that meet in creases. */
function facet(u: number, v: number): number {
  const p = u * 0.36 + 0.12 * Math.sin(v * 0.9), q = v * 0.3 + 0.1 * Math.sin(u * 0.7), i = Math.floor(p), j = Math.floor(q); let low = 9;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ci = i + a, cj = j + b, dx = p - ci - dice(ci, cj, 1), dy = q - cj - dice(ci, cj, 2); low = Math.min(low, dice(ci, cj, 3) * 0.9 + dx * (dice(ci, cj, 4) - 0.5) * 1.5 + dy * (dice(ci, cj, 5) - 0.5) * 1.5 + Math.hypot(dx, dy) * 0.45); }
  return Math.max(0, Math.min(1.15, low));
}

/** Sixteen ways to look around a point. */
const AROUND: P3[] = Array.from({ length: 16 }, (_, n) => { const y = 1 - (n + 0.5) / 8, r = Math.sqrt(1 - y * y), a = n * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });

/**
 * The visible surface of the glacier. Points move only into the ice, so what is drawn never sticks out of what she collides with:
 * floors by centimetres, walls and ceilings by more, cliffs out of reach by metres. The unseen top is left out.
 * Each point also learns how hidden it is, whether it lies in a cave, and how much snow has drifted against it (`air`, read by `iceMaterial`).
 */
export function surface(mass: Mass, look: SurfaceLook): BufferGeometry[] {
  const plain = look.plain ?? false;
  const soft = !plain && (look.fine ?? 1) < 0.7, axes = [refine(mass.lines[0], ...look.x, look.fine, soft), refine(mass.lines[1], ...look.y, look.fine, soft, look.calm?.[0]), refine(mass.lines[2], ...look.z, look.fine, soft, look.calm?.[1])] as const;
  const [X, Y, Z] = axes, top = mass.lines[1].at(-1)!;
  const left = new Set<string>();
  if (look.leave) for (let k = 0; k + 1 < mass.lines[2].length; k++) for (let j = 0; j + 1 < mass.lines[1].length; j++) for (let i = 0; i + 1 < mass.lines[0].length; i++) {
    const c = [i, j, k].map((n, a) => (mass.lines[a]![n]! + mass.lines[a]![n + 1]!) / 2); if (look.leave.some((b) => c.every((v, a) => v > b.min[a]! && v < b.max[a]!))) left.add(`${i},${j},${k}`);
  }
  const filled = left.size ? (i: number, j: number, k: number) => mass.solid(i, j, k) && !left.has(`${i},${j},${k}`) : (i: number, j: number, k: number) => mass.solid(i, j, k);
  // Faces per grid point, shared by all chunks, so neighbouring chunks move their common points alike.
  const touching = new Map<number, number>(), nx = X.at.length, ny = Y.at.length, key = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const quads: [number, number[][]][] = [];
  const face = (side: number, corners: number[][]) => { quads.push([side, corners]); for (const c of corners) { const n = key(c[0]!, c[1]!, c[2]!); touching.set(n, (touching.get(n) ?? 0) | (1 << side)); } };
  // Where the parts of each cell of the level begin; only cells that border on open space have faces.
  const starts = axes.map(({ cell }) => { const out: number[] = []; cell.forEach((c, n) => { if (out[c] === undefined) out[c] = n; }); out.push(cell.length); return out; }) as [number[], number[], number[]];
  for (let c = 0; c + 1 < starts[2].length; c++) for (let b = 0; b + 1 < starts[1].length; b++) for (let a = 0; a + 1 < starts[0].length; a++) {
    if (!filled(a, b, c)) continue;
    const i0 = starts[0][a]!, i1 = starts[0][a + 1]!, j0 = starts[1][b]!, j1 = starts[1][b + 1]!, k0 = starts[2][c]!, k1 = starts[2][c + 1]!;
    if ((plain || i1 < X.cell.length) && !filled(a + 1, b, c)) for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) face(0, [[i1, j, k + 1], [i1, j, k], [i1, j + 1, k], [i1, j + 1, k + 1]]);
    if ((plain || i0 > 0) && !filled(a - 1, b, c)) for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) face(1, [[i0, j, k], [i0, j, k + 1], [i0, j + 1, k + 1], [i0, j + 1, k]]);
    if ((plain || Y.at[j1]! < top) && !filled(a, b + 1, c)) for (let k = k0; k < k1; k++) for (let i = i0; i < i1; i++) face(2, [[i, j1, k + 1], [i + 1, j1, k + 1], [i + 1, j1, k], [i, j1, k]]);
    if ((plain || j0 > 0) && !filled(a, b - 1, c)) for (let k = k0; k < k1; k++) for (let i = i0; i < i1; i++) face(3, [[i, j0, k], [i + 1, j0, k], [i + 1, j0, k + 1], [i, j0, k + 1]]);
    if ((plain || k1 < Z.cell.length) && !filled(a, b, c + 1)) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) face(4, [[i, j, k1], [i + 1, j, k1], [i + 1, j + 1, k1], [i, j + 1, k1]]);
    if (!filled(a, b, c - 1)) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) face(5, [[i + 1, j, k0], [i, j, k0], [i, j + 1, k0], [i + 1, j + 1, k0]]);
  }
  // Which cell of the level a coordinate falls in, in steps of a quarter metre.
  const tables = mass.lines.map((l) => { const n = Math.round((l.at(-1)! - l[0]!) * 4), t = new Int16Array(n); for (let c = 0, q = 0; q < n; q++) { while (l[0]! + (q + 0.5) / 4 > l[c + 1]!) c++; t[q] = c; } return t; });
  const cell = (a: 0 | 1 | 2, v: number) => tables[a]![Math.floor((v - mass.lines[a][0]!) * 4)] ?? -1;
  const inside = (x: number, y: number, z: number) => filled(cell(0, x), cell(1, y), cell(2, z));

  const place = (i: number, j: number, k: number): { at: P3; air: P3 } => {
    const x = X.at[i]!, y = Y.at[j]!, z = Z.at[k]!;
    if (plain) return { at: [x, y, z], air: [0, 0, 0] };
    const f = touching.get(key(i, j, k))!, has = (side: number) => (f >> side) & 1, floor = has(2), ox = has(0) - has(1), oz = has(4) - has(5), wall = ox !== 0 || oz !== 0;
    // How open it is here.
    let open = 0; for (const d of AROUND) { let s = 0; while (s < 4 && !inside(x + d[0] * REACH[s]!, y + d[1] * REACH[s]!, z + d[2] * REACH[s]!)) s++; open += s / 4; }
    const px = x + ox * 0.3, pz = z + oz * 0.3; let roof = 0;
    for (const [dx, dz] of ROOF) for (let s = 0.6; s < 24; s += 1.2) if (inside(px + dx * s, y + s, pz + dz * s)) { roof += 0.2; break; }
    let high = 99; if (floor) high = 0; else if (wall) for (let s = 0.12; s < 12; s += 0.25) if (inside(px, y - s, pz)) { high = s; break; }
    const n = rough(x, y, z), sunk = look.skyline !== undefined && y >= look.skyline;
    // Metres down from the edge of the ledge above, for the lip of snow that hangs over it.
    let below = floor ? 0 : 9; if (wall && !floor) for (const s of [0.1, 0.25, 0.45, 0.75, 1.1]) if (!inside(x - ox * 0.3, y + s, z - oz * 0.3)) { below = s; break; }
    // Broken off in steps, with clefts from top to bottom.
    const reach = look.deep?.([x, y, z]) ?? 0, steps = reach > 0 ? noise(x * 0.23 + 5, y * 0.17, z * 0.23) : 0, block = (Math.floor(steps * 5) + Math.min(1, ((steps * 5) % 1) * 4)) / 5.5, cleft = reach > 0 ? Math.max(0, noise(x * 0.31 + 50, y * 0.03, z * 0.31 + 9) - 0.56) * 3.6 : 0;
    const far = reach, wear = look.wear ?? 0.75; let depth = soft ? wear * (n * 0.7 + facet(ox ? z + ox * 40 : x + oz * 70, y) * 0.5) : wear * n;
    if (floor && !sunk) depth = soft ? Math.max(0, noise(x * 2.3 + 11, y, z * 2.3) - 0.5) * 0.36 + Math.max(0, noise(x * 0.7 + 5, y, z * 0.7) - 0.3) * 0.26 : 0.14 * n;
    if (far > 0 && !(floor && !sunk)) depth = Math.max(0, far * (block * 0.62 + n * 0.3 + cleft - 0.08)) + 0.1;
    else if (soft && ox && oz) depth += 0.3 * noise(x * 0.9 + 3, y * 0.7, z * 0.9);
    const back = wall && !floor && !far ? look.back?.([x, y, z]) ?? 0 : 0; if (back) depth = back + 0.15 * n;
    if (!far && wall && look.groove) depth += look.groove([x, y, z]);
    if (!floor) depth = Math.min(depth, 0.1 + high * 0.55);
    // Snow hangs over the edge by a few centimetres; the ice under it has been eaten away.
    if (soft && wall && !floor && below < 1.2) depth = below < 0.2 ? Math.max(0, noise(x * 0.7 + 5, y + 0.1, z * 0.7) - 0.3) * 0.26 - 0.02 - 0.05 * noise(x * 1.7, 3, z * 1.7) : Math.max(depth, 0.12 + 0.1 * n) * Math.min(1, 0.35 + below * 0.7);
    if (back) {
      // Under the edge hangs a thick lip of packed snow and ice, which runs back to the blocks that stand there. At the foot snow has drifted against them, here knee-high and there hardly at all.
      const ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, heap = 0.1 + 2 * noise(x * 0.55 + 21, 4, z * 0.55), dive = look.groove?.([x, y, z]) ?? 0;
      if (below >= 0.2 && below < 1.2) depth = 0.03 + 0.12 * n + back * 0.75 * ease(0.4, 1.35, below); else if (below > 1.2) depth = back + 0.15 * n;
      if (ox === 0 || oz === 0 || high < 0.5) depth = Math.min(depth, 0.02 + 0.05 * n + back * ease(heap * 0.45, heap * 1.25, high));
      if (below >= 0.2) depth += dive;
    }
    // Never past the next point of the top behind it, or the edge would fold over.
    if (look.skyline !== undefined) depth = Math.min(depth, far * 0.95 + (far > 0 ? 0 : 0.5));
    // The waves eat into the foot of the ice.
    if (look.drowned && high > 11 && y > -2 && y < 1.4) depth += 0.5 * Math.exp(-(((y - 0.1) / 0.7) ** 2));
    // Close to an outer corner a wall that steps back gets shorter too, or its two sides would pass through each other.
    let alongX = 0, alongZ = 0;
    if (back && !(ox && oz)) for (const s of [0.35, 0.7, 1.05]) { if (s > depth) break; const a = !inside(x - ox * 0.3 + oz * s, y, z - oz * 0.3 + ox * s), b = !inside(x - ox * 0.3 - oz * s, y, z - oz * 0.3 - ox * s); if (a === b) { if (a) break; continue; } const by = (depth - s + 0.35) * (a ? -1 : 1); alongX = oz * by; alongZ = ox * by; break; }
    // Floors roll by a few centimetres and rise against the walls.
    let lift = 0;
    if (floor) { lift = (noise(x * 0.55 + 40, 7, z * 0.55 - 13) - 0.62) * 0.075; if (soft && !wall) { let by = 0; for (const [dx, dz] of BESIDE) if (inside(x + dx * 0.13, y + 0.2, z + dz * 0.13)) by = Math.max(by, 1); else if (inside(x + dx * 0.32, y + 0.2, z + dz * 0.32)) by = Math.max(by, 0.45); lift += by * (0.02 + 0.1 * noise(x * 0.8, 5, z * 0.8)); } }
    const at: P3 = [x - ox * depth + alongX, y + lift + has(3) * rough(x + 40, y + 7, z - 13) * 0.9 * (wall ? 0.5 : 1) + (y === top ? (n - 0.35) * 5 : 0), z - oz * depth + alongZ];
    // The whole wall settles with its top, so nothing folds over.
    if (look.skyline !== undefined && far > 0 && y > 0) at[1] -= y * (noise(x * 0.07 + 3, 1, z * 0.07) * 0.75 + noise(x * 0.3, 2, z * 0.3) * 0.25) * far * 0.2;
    // The foot of a wall: solid just inside it and above.
    if (wall && floor && look.feet && inside(x - ox * 0.3, y + 0.3, z - oz * 0.3)) look.feet.push({ at, out: [ox, oz], high: 0 });
    const wet = look.drowned?.([px, y, pz]) ?? false;
    if (wall && has(3) && !floor && !wet && look.eaves) look.eaves.push({ at, out: [ox, oz], high });
    if (wall && !floor && !wet && below < 0.2 && high > 0.5 && look.lips) look.lips.push({ at, out: [ox, oz], high });
    // Snow does not hide the sides of low steps.
    const drift = wet || !wall ? 0 : Math.max(0, 1 - high / 1.3) * (inside(x - ox * 0.3, y - high + 1.2, z - oz * 0.3) ? 1 : 0.2);
    return { at, air: [1 - open / 8, wet ? 2 : roof, back && below < 0.9 ? Math.max(drift, 0.62 - 0.4 * below) : drift] };
  };
  const front = (side: number, corners: number[][]) => {
    const p = [0, 1, 2].map((a) => corners.reduce((sum, c) => sum + axes[a]!.at[c[a]!]!, 0) / 4) as P3;
    p[side < 2 ? 0 : side < 4 ? 1 : 2] += side % 2 === 0 ? 0.05 : -0.05; return p;
  };
  // Points first, so that edges can be rounded and normals agree where two parts of the drawing meet.
  const ids = new Map<number, number>(), /** Where each place went in `points`. */ hung = new Map<P3, number>(), points: number[] = [], air: number[] = [], stiff: number[] = [], faces: { name: string; v: [number, number, number, number] }[] = [];
  for (const [side, corners] of quads) {
    const c = corners[0]!, name = look.part ? look.part(front(side, corners)) : `${Math.floor(X.at[c[0]!]! / 28)},${Math.floor(Z.at[c[2]!]! / 28)}`;
    const v = corners.map(([i, j, k]) => {
      const id = key(i!, j!, k!) * 6 + (plain ? side : 0); let at = ids.get(id);
      if (at === undefined) { const p = place(i!, j!, k!); at = points.length / 3; hung.set(p.at, points.length); points.push(...p.at); air.push(...p.air); ids.set(id, at); stiff.push((touching.get(key(i!, j!, k!))! >> 2) & 1 ? 3 : (f => (f & 3) && (f & 48))(touching.get(key(i!, j!, k!))!) ? 9 : 4); }
      return at;
    });
    faces.push({ name, v: v as [number, number, number, number] });
  }
  if (soft) relax(points, faces.map((f) => f.v), stiff, 9);
  // Rounding moves an edge by centimetres, but the open one along the top by metres: icicles go with it, or they would hang in the air.
  for (const s of [...(look.eaves ?? []), ...(look.lips ?? [])]) { const n = hung.get(s.at); if (n === undefined) continue; const now: P3 = [points[n]!, points[n + 1]!, points[n + 2]!]; if (Math.hypot(now[0] - s.at[0], now[1] - s.at[1], now[2] - s.at[2]) > LOOSE) s.at = now; }
  const count = points.length / 3, turned = new Float32Array(count * 3);
  for (const { v: [a, b, c, d] } of faces) {
    const ex = points[c * 3]! - points[a * 3]!, ey = points[c * 3 + 1]! - points[a * 3 + 1]!, ez = points[c * 3 + 2]! - points[a * 3 + 2]!, fx = points[d * 3]! - points[b * 3]!, fy = points[d * 3 + 1]! - points[b * 3 + 1]!, fz = points[d * 3 + 2]! - points[b * 3 + 2]!;
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx; const l = Math.sqrt(Math.hypot(nx, ny, nz)) || 1; nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c, d]) { turned[p * 3]! += nx; turned[p * 3 + 1]! += ny; turned[p * 3 + 2]! += nz; }
  }
  const chunks = new Map<string, { from: number[]; index: number[]; seen: Map<number, number> }>();
  for (const { name, v } of faces) {
    let chunk = chunks.get(name); if (!chunk) chunks.set(name, chunk = { from: [], index: [], seen: new Map() });
    const [a, b, c, d] = v.map((p) => { let q = chunk.seen.get(p); if (q === undefined) { chunk.seen.set(p, q = chunk.from.length); chunk.from.push(p); } return q; }) as [number, number, number, number];
    chunk.index.push(a, b, c, a, c, d);
  }
  return [...chunks].map(([name, { from, index }]) => {
    const g = new BufferGeometry(), pick = (list: ArrayLike<number>) => { const out = new Float32Array(from.length * 3); from.forEach((p, n) => { for (let a = 0; a < 3; a++) out[n * 3 + a] = list[p * 3 + a]!; }); return new BufferAttribute(out, 3); };
    g.name = name; g.setAttribute('position', pick(points)); g.setAttribute('normal', pick(turned)); if (!plain) g.setAttribute('air', pick(air));
    g.setIndex(index); g.normalizeNormals();
    return g;
  });
}
/** Pulls every point toward its neighbours: flat parts stay as they are, edges and corners become round. */
function relax(points: number[], faces: readonly (readonly number[])[], /** Rounds for each point; floors take fewer. */ rounds: readonly number[], times: number) {
  const n = points.length, sum = new Float32Array(n), many = new Uint8Array(n / 3);
  for (let t = 0; t < times; t++) {
    sum.fill(0); many.fill(0);
    for (const f of faces) for (let k = 0; k < 4; k++) { const a = f[k]! * 3, b = f[(k + 1) % 4]! * 3; for (let c = 0; c < 3; c++) { sum[a + c]! += points[b + c]!; sum[b + c]! += points[a + c]!; } many[a / 3]!++; many[b / 3]!++; }
    for (let p = 0; p < n; p++) { const c = many[(p / 3) | 0]!; if (c && t < rounds[(p / 3) | 0]!) points[p] = points[p]! * 0.5 + (sum[p]! / c) * 0.5; }
  }
}
/** Metres from the drawn ice at which an icicle is seen to hang loose. */
const LOOSE = 0.5;
const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const REACH = [0.45, 1.1, 2.2, 3.8], ROOF = [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const;

/** A broken plate that fills a box: an uneven outline with cut corners and bevelled edges. */
export function plate(size: P3, seed = 0, cut = 0.3): BufferGeometry {
  const [w, h, d] = size, hash = (a: number) => { const n = Math.sin(a * 91.7 + seed * 13.1) * 43758.5453; return n - Math.floor(n); }, rim: [number, number][] = [], corners: [number, number][] = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  // Around the box: two points at each cut corner and a few along each side.
  corners.forEach(([sx, sz], c) => {
    const [nx, nz] = corners[(c + 1) % 4]!, a = cut * (0.5 + hash(c + 1) * 1.1), b = cut * (0.5 + hash(c + 9) * 1.1), x = sx * w / 2, z = sz * d / 2, ex = nx * w / 2, ez = nz * d / 2, l = Math.hypot(ex - x, ez - z), ux = (ex - x) / l, uz = (ez - z) / l;
    const last: [number, number] = [ex - ux * b, ez - uz * b], first: [number, number] = [x + ux * a, z + uz * a], parts = Math.max(2, Math.round(l / 0.9));
    for (let n = 0; n <= parts; n++) { const t = n / parts, inn = n && n < parts ? hash(c * 17 + n * 3) * cut * 0.45 : 0; rim.push([first[0] + (last[0] - first[0]) * t + uz * inn * Math.sign(-x * uz + z * ux || 1), first[1] + (last[1] - first[1]) * t - ux * inn * Math.sign(-x * uz + z * ux || 1)]); }
  });
  const bevel = Math.min(0.09, h * 0.25), rows: [number, number][] = [[h / 2, bevel * 0.9], [h / 2 - bevel * 0.6, 0], [-h * 0.12, 0.02], [-h / 2, h * 0.32]], at: number[] = [], n = rim.length;
  const point = (k: number, row: number): P3 => { const [x, z] = rim[k % n]!, r = Math.hypot(x, z) || 1, [y, inset] = rows[row]!, q = 1 - (inset + (row > 1 ? hash((k % n) * 5 + row) * h * 0.3 : 0)) / r; return [x * q, y + (row === 2 ? (hash((k % n) + row * 31) - 0.5) * h * 0.4 : 0), z * q]; };
  for (let k = 0; k < n; k++) {
    at.push(0, h / 2, 0, ...point(k + 1, 0), ...point(k, 0)); at.push(0, -h / 2, 0, ...point(k, 3), ...point(k + 1, 3));
    for (let r = 0; r < 3; r++) { const a = point(k, r), b = point(k + 1, r), c = point(k + 1, r + 1), e = point(k, r + 1); at.push(...a, ...b, ...c, ...a, ...c, ...e); }
  }
  // The outline runs clockwise from above, so turn the faces outward.
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.computeVertexNormals();
  const p = g.attributes.position!, m = g.attributes.normal!; let out = 0; for (let k = 0; k < p.count; k++) out += p.getX(k) * m.getX(k) + p.getY(k) * m.getY(k) + p.getZ(k) * m.getZ(k);
  if (out < 0) { for (let k = 0; k < p.count; k += 3) { const x = p.getX(k + 1), y = p.getY(k + 1), z = p.getZ(k + 1); p.setXYZ(k + 1, p.getX(k + 2), p.getY(k + 2), p.getZ(k + 2)); p.setXYZ(k + 2, x, y, z); } g.computeVertexNormals(); }
  return g;
}

/** A pile of broken plates that were pushed over each other, filling a box. The top stays flat to walk on. */
export function pile(size: P3, seed = 0): BufferGeometry {
  const random = (n: number) => { const v = Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453; return v - Math.floor(v); }, half = size.map((s) => s / 2) as P3, v = new Vector3();
  const top = wornBox([size[0] - 0.02, 0.44, size[2] - 0.02], 0.2, seed, 0.14).toNonIndexed().translate(0, half[1] - 0.22, 0), core = wornBox([size[0] - 0.55, size[1] - 0.3, size[2] - 0.55], 0.12, seed).toNonIndexed(), parts = [top, core.translate(0, -0.14, 0)];
  core.computeVertexNormals(); top.computeVertexNormals();
  const count = Math.round((size[0] + size[2]) * size[1] * 1.15);
  for (let n = 0; n < count; n++) {
    const wide = 1.2 + random(n) * 1.7, thick = 0.3 + random(n + 100) * 0.38, g = plate([wide, thick, wide * (0.6 + random(n + 200) * 0.4)], seed + n, 0.26), face = random(n + 300) * (size[0] + size[2]), onX = face > size[0], s = random(n + 400) < 0.5 ? -1 : 1, along = random(n + 500) - 0.5;
    // Each leans out of the heap, most of them flat, some pushed upright.
    const steep = random(n + 600) ** 2 * 1.1 + 0.08, y = -half[1] + (random(n + 700) ** 1.25) * (size[1] - 0.45);
    g.rotateY(random(n + 800) * 6.3); if (onX) g.rotateZ(s * steep); else g.rotateX(-s * steep);
    g.translate(onX ? s * (half[0] - 0.42) : along * size[0], y, onX ? along * size[2] : s * (half[2] - 0.42));
    const p = g.attributes.position!; for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); for (const a of [0, 1, 2] as const) { const most = half[a] - (a === 1 ? 0.3 : 0) + (a === 1 ? 0 : rough(v.x * 2 + seed, v.y * 2, v.z * 2) * 0.12 - 0.02); v.setComponent(a, Math.max(-half[a] - (a === 1 ? 0.3 : 0.1), Math.min(most, v.getComponent(a)))); if (a !== 1) v.setComponent(a, Math.max(-most, v.getComponent(a))); } p.setXYZ(k, v.x, v.y, v.z); }
    g.computeVertexNormals(); parts.push(g);
  }
  const all = mergeGeometries(parts.map((g) => { for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name); return g; }))!, at = all.attributes.position!, air = new Float32Array(at.count * 3);
  // Dark in the gaps between the plates and toward the foot, bright along what sticks out.
  for (let k = 0; k < at.count; k++) { const back = Math.min(half[0] - Math.abs(at.getX(k)), half[2] - Math.abs(at.getZ(k))), up = half[1] - at.getY(k); air[k * 3] = up < 0.1 ? 0 : Math.min(0.5, Math.max(0, back - 0.06) * 1.1 + Math.min(0.2, Math.max(0, up - 0.45) * 0.1)) - (back < 0.05 ? 0.2 : 0); }
  all.setAttribute('air', new BufferAttribute(air, 3)); return all;
}

/** A chunk of broken ice about one metre wide, split along many planes. */
export function chunk(seed = 1, detail = 1): BufferGeometry {
  const g = new IcosahedronGeometry(0.5, detail), p = g.attributes.position!, v = new Vector3();
  const cuts = Array.from({ length: 11 }, (_, n) => { const y = 1 - (n + 0.5) / 5.5, r = Math.sqrt(1 - y * y), a = n * 2.4 + seed; return { d: new Vector3(Math.cos(a) * r + noise(n * 5.3 + seed, 1, 0) - 0.5, y + noise(n * 3.1, seed, 2) - 0.5, Math.sin(a) * r + noise(n * 7.7, 4, seed) - 0.5).normalize(), at: 0.27 + dice(n, seed, 3) * 0.14 }; });
  for (let n = 0; n < p.count; n++) { v.fromBufferAttribute(p, n); let k = 1; for (const { d, at } of cuts) { const reach = v.dot(d); if (reach > at) k = Math.min(k, at / reach); } p.setXYZ(n, v.x * k * 1.3, v.y * k * 0.95, v.z * k * 1.1); }
  g.computeVertexNormals();
  return g;
}

/** An icicle that hangs from its origin, one metre long: ribbed, a little bent. */
export function icicle(sides = 7, rings = 8): BufferGeometry {
  const g = new CylinderGeometry(1, 1, 1, sides, rings, true).translate(0, -0.5, 0), p = g.attributes.position!;
  for (let n = 0; n < p.count; n++) {
    const x = p.getX(n), y = p.getY(n), z = p.getZ(n), t = -y, r = (Math.max(0, 1 - t) ** 0.8 * (1 + Math.sin(t * 34) * 0.07 * (1 - t)) + 0.25 * Math.exp(-t * 14)) * 0.17;
    p.setXYZ(n, x * r + Math.sin(t * 3) * 0.02 * t, y, z * r + Math.sin(t * 2.2 + 1) * 0.025 * t);
  }
  g.computeVertexNormals();
  return g;
}

/** A block of ice with worn, rounded and chipped edges and a slightly uneven surface. */
export function wornBox(size: [number, number, number], wear = 0.12, seed = 0, cell = 0.16): BufferGeometry {
  const parts = size.map((s) => Math.max(4, Math.ceil(s / cell))) as [number, number, number], round = Math.min(wear * 1.3, Math.min(...size) * 0.3);
  const box = new BoxGeometry(...size, ...parts); box.deleteAttribute('uv'); box.deleteAttribute('normal');
  const g = mergeVertices(box, 1e-3), p = g.attributes.position!, v = new Vector3(), c = new Vector3();
  for (let n = 0; n < p.count; n++) {
    v.fromBufferAttribute(p, n);
    // Chips along the edges are deeper than the wear of the faces.
    const r = rough(v.x * 2 + seed, v.y * 2, v.z * 2 + seed), chip = Math.max(0, noise(v.x * 1.9 + seed, v.y * 1.9 + 7, v.z * 1.9) - 0.55) * 2, k = round * (1 + chip * 1.4);
    c.set(...size.map((s, a) => { const h = s / 2 - k; return Math.max(-h, Math.min(h, v.getComponent(a))); }) as P3);
    const out = v.clone().sub(c), l = out.length() || 1; out.multiplyScalar((k - wear * r * (v.y > size[1] / 2 - 1e-3 ? 0.25 : 0.8)) / l); v.copy(c).add(out);
    p.setXYZ(n, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
