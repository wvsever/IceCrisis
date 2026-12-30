import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, IcosahedronGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Mass } from '../sim/solid';

/** Smooth noise in space, 0 to 1. */
function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const at = (a: number, b: number, c: number) => { const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return n - Math.floor(n); };
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(mix(mix(at(xi, yi, zi), at(xi + 1, yi, zi), u), mix(at(xi, yi + 1, zi), at(xi + 1, yi + 1, zi), u), v), mix(mix(at(xi, yi, zi + 1), at(xi + 1, yi, zi + 1), u), mix(at(xi, yi + 1, zi + 1), at(xi + 1, yi + 1, zi + 1), u), v), w);
}
export const rough = (x: number, y: number, z: number) => noise(x * 0.34, y * 0.42, z * 0.34) * 0.65 + noise(x * 1.05 + 9, y * 1.1, z * 1.05) * 0.35;

/** Splits the grid lines so that no cell is wider than about a metre where she can go. */
function refine(lines: readonly number[], from: number, to: number, fine = 1): { at: number[]; cell: number[] } {
  const at = [lines[0]!], cell: number[] = [];
  for (let n = 0; n + 1 < lines.length; n++) {
    const a = lines[n]!, b = lines[n + 1]!, parts = Math.max(1, Math.ceil((b - a) / (a >= from && b <= to ? fine : 3.5)));
    for (let p = 1; p <= parts; p++) { at.push(a + ((b - a) * p) / parts); cell.push(n); }
  }
  return { at, cell };
}

type P3 = [number, number, number];
/** A place on the surface where something can lie or hang, and the way out of the wall there. */
export interface Spot { at: P3; out: [number, number]; /** Metres down to the floor. */ high: number }

export interface SurfaceLook {
  /** Where the grid is fine. */
  x: [number, number]; y: [number, number]; z: [number, number]; fine?: number;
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
  /** Filled with places for rubble (at the foot of walls) and icicles (under edges). */
  feet?: Spot[]; eaves?: Spot[];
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
  const axes = [refine(mass.lines[0], ...look.x, look.fine), refine(mass.lines[1], ...look.y, look.fine), refine(mass.lines[2], ...look.z, look.fine)] as const;
  const [X, Y, Z] = axes, top = mass.lines[1].at(-1)!;
  const left = new Set<string>();
  if (look.leave) for (let k = 0; k + 1 < mass.lines[2].length; k++) for (let j = 0; j + 1 < mass.lines[1].length; j++) for (let i = 0; i + 1 < mass.lines[0].length; i++) {
    const c = [i, j, k].map((n, a) => (mass.lines[a]![n]! + mass.lines[a]![n + 1]!) / 2); if (look.leave.some((b) => c.every((v, a) => v > b.min[a]! && v < b.max[a]!))) left.add(`${i},${j},${k}`);
  }
  const filled = left.size ? (i: number, j: number, k: number) => mass.solid(i, j, k) && !left.has(`${i},${j},${k}`) : (i: number, j: number, k: number) => mass.solid(i, j, k);
  const solid = (i: number, j: number, k: number) => filled(X.cell[i] ?? -1, Y.cell[j] ?? -1, Z.cell[k] ?? -1);
  const chunks = new Map<string, { points: number[]; air: number[]; index: number[]; seen: Map<number, number> }>();
  // Faces per grid point, shared by all chunks, so neighbouring chunks move their common points alike.
  const touching = new Map<number, number>(), nx = X.at.length, ny = Y.at.length, key = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const quads: [number, number[][]][] = [];
  for (let k = 0; k < Z.cell.length; k++) for (let j = 0; j < Y.cell.length; j++) for (let i = 0; i < X.cell.length; i++) {
    if (!solid(i, j, k)) continue;
    const face = (side: number, corners: number[][]) => { quads.push([side, corners]); for (const c of corners) { const n = key(c[0]!, c[1]!, c[2]!); touching.set(n, (touching.get(n) ?? 0) | (1 << side)); } };
    if ((plain || i + 1 < X.cell.length) && !solid(i + 1, j, k)) face(0, [[i + 1, j, k + 1], [i + 1, j, k], [i + 1, j + 1, k], [i + 1, j + 1, k + 1]]);
    if ((plain || i > 0) && !solid(i - 1, j, k)) face(1, [[i, j, k], [i, j, k + 1], [i, j + 1, k + 1], [i, j + 1, k]]);
    if ((plain || Y.at[j + 1]! < top) && !solid(i, j + 1, k)) face(2, [[i, j + 1, k + 1], [i + 1, j + 1, k + 1], [i + 1, j + 1, k], [i, j + 1, k]]);
    if ((plain || j > 0) && !solid(i, j - 1, k)) face(3, [[i, j, k], [i + 1, j, k], [i + 1, j, k + 1], [i, j, k + 1]]);
    if ((plain || k + 1 < Z.cell.length) && !solid(i, j, k + 1)) face(4, [[i, j, k + 1], [i + 1, j, k + 1], [i + 1, j + 1, k + 1], [i, j + 1, k + 1]]);
    if (!solid(i, j, k - 1)) face(5, [[i + 1, j, k], [i, j, k], [i, j + 1, k], [i + 1, j + 1, k]]);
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
    const n = rough(x, y, z), m = rough(x + 40, y + 7, z - 13), sunk = look.skyline !== undefined && y >= look.skyline;
    // Broken off in steps, with clefts from top to bottom.
    const steps = noise(x * 0.23 + 5, y * 0.17, z * 0.23), block = (Math.floor(steps * 5) + Math.min(1, ((steps * 5) % 1) * 4)) / 5.5, cleft = Math.max(0, noise(x * 0.31 + 50, y * 0.03, z * 0.31 + 9) - 0.6) * 2.4;
    const far = look.deep?.([x, y, z]) ?? 0, wear = look.wear ?? 0.75; let depth = floor && !sunk ? 0.14 * n : wear * n;
    if (far > 0 && !(floor && !sunk)) depth = Math.max(0, far * (block * 0.62 + n * 0.3 + cleft - 0.08)) + 0.1;
    if (!floor) depth = Math.min(depth, 0.1 + high * 0.55);
    // Never past the next point of the top behind it, or the edge would fold over.
    if (look.skyline !== undefined) depth = Math.min(depth, far * 0.95);
    // The waves eat into the foot of the ice.
    if (look.drowned && high > 11 && y > -2 && y < 1.4) depth += 0.5 * Math.exp(-(((y - 0.1) / 0.7) ** 2));
    const at: P3 = [x - ox * depth, y - floor * m * 0.05 + has(3) * m * 0.9 * (wall ? 0.5 : 1) + (y === top ? (n - 0.35) * 5 : 0), z - oz * depth];
// The whole wall settles with its top, so nothing folds over.
    if (look.skyline !== undefined && far > 0 && y > 0) at[1] -= y * (noise(x * 0.07 + 3, 1, z * 0.07) * 0.75 + noise(x * 0.3, 2, z * 0.3) * 0.25) * far * 0.2;
    // The foot of a wall: solid just inside it and above.
    if (wall && floor && look.feet && inside(x - ox * 0.3, y + 0.3, z - oz * 0.3)) look.feet.push({ at, out: [ox, oz], high: 0 });
    const wet = look.drowned?.([px, y, pz]) ?? false;
    if (wall && has(3) && !floor && !wet && look.eaves) look.eaves.push({ at, out: [ox, oz], high });
    // Snow does not hide the sides of low steps.
    const drift = wet || !wall ? 0 : Math.max(0, 1 - high / 1.3) * (inside(x - ox * 0.3, y - high + 1.2, z - oz * 0.3) ? 1 : 0.2);
    return { at, air: [1 - open / 8, wet ? 2 : roof, drift] };
  };
  const front = (side: number, corners: number[][]) => {
    const p = [0, 1, 2].map((a) => corners.reduce((sum, c) => sum + axes[a]!.at[c[a]!]!, 0) / 4) as P3;
    p[side < 2 ? 0 : side < 4 ? 1 : 2] += side % 2 === 0 ? 0.05 : -0.05; return p;
  };
  const placed = new Map<number, ReturnType<typeof place>>();
  for (const [side, corners] of quads) {
    const c = corners[0]!, name = look.part ? look.part(front(side, corners)) : `${Math.floor(X.at[c[0]!]! / 28)},${Math.floor(Z.at[c[2]!]! / 28)}`;
    let chunk = chunks.get(name);
    if (!chunk) chunks.set(name, chunk = { points: [], air: [], index: [], seen: new Map() });
    // Floors keep their own points, so the edge between snow and wall stays crisp. Tops out of reach do not need it.
    const flat = plain ? side : side === 2 ? 1 : 0;
    const v = corners.map(([i, j, k]) => {
      const spot = key(i!, j!, k!), id = spot * 6 + flat;
      let at = chunk.seen.get(id);
      if (at === undefined) {
        let p = placed.get(spot); if (!p) placed.set(spot, p = place(i!, j!, k!));
        at = chunk.points.length / 3; chunk.points.push(...p.at); chunk.air.push(p.air[0], p.air[1], flat ? 0 : p.air[2]); chunk.seen.set(id, at);
      }
      return at;
    });
    chunk.index.push(v[0]!, v[1]!, v[2]!, v[0]!, v[2]!, v[3]!);
  }
  return [...chunks].map(([name, { points, index, air }]) => {
    const g = new BufferGeometry(); g.name = name;
    g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
    if (!plain) g.setAttribute('air', new BufferAttribute(new Float32Array(air), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  });
}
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
  const top = plate([size[0] - 0.02, 0.42, size[2] - 0.02], seed, 0.42).translate(0, half[1] - 0.21, 0), core = wornBox([size[0] - 0.55, size[1] - 0.3, size[2] - 0.55], 0.12, seed).toNonIndexed(), parts = [top, core.translate(0, -0.14, 0)];
  core.computeVertexNormals();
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
  return mergeGeometries(parts.map((g) => { for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name); return g; }));
}

/** A chunk of broken ice about one metre wide. */
export function chunk(seed = 1, detail = 1): BufferGeometry {
  const g = new IcosahedronGeometry(0.5, detail), p = g.attributes.position!, v = new Vector3(), cuts = Array.from({ length: 7 }, (_, n) => new Vector3(noise(n * 5.3 + seed, 1, 0) - 0.5, noise(n * 3.1, seed, 2) - 0.5, noise(n * 7.7, 4, seed) - 0.5).normalize());
  // Cut by flat planes.
  for (let n = 0; n < p.count; n++) { v.fromBufferAttribute(p, n); for (const [k, c] of cuts.entries()) { const over = v.dot(c) - 0.27 - (k % 3) * 0.04; if (over > 0) v.addScaledVector(c, -over); } p.setXYZ(n, v.x * 1.15, v.y * 0.85, v.z); }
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

/** A block of ice with worn edges and a slightly uneven surface. */
export function wornBox(size: [number, number, number], wear = 0.12, seed = 0): BufferGeometry {
  const parts = size.map((s) => Math.max(2, Math.ceil(s / 0.45))) as [number, number, number];
  const g = new BoxGeometry(...size, ...parts), p = g.attributes.position!, v = new Vector3();
  for (let n = 0; n < p.count; n++) {
    v.fromBufferAttribute(p, n);
    const r = rough(v.x * 2 + seed, v.y * 2, v.z * 2 + seed), edge = [0, 1, 2].filter((a) => Math.abs(v.getComponent(a)) > size[a]! / 2 - 1e-3).length;
    for (let a = 0; a < 3; a++) if (Math.abs(v.getComponent(a)) > size[a]! / 2 - 1e-3) v.setComponent(a, v.getComponent(a) - Math.sign(v.getComponent(a)) * wear * (a === 1 && v.y > 0 ? 0.35 : 1) * (r * 0.7 + (edge > 1 ? 0.7 : 0)));
    p.setXYZ(n, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
