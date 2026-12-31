/** Shapes of broken ice: plates, pancakes, chunks and seracs. All are made in code and always the same. */
import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Vector3 } from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const hash = (x: number, y: number, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
/** Soft noise from 0 to 1 with one bump in each unit. */
export const value = (x: number, y: number, s = 0) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };

/** Smooth where the ice has melted round, sharp where it broke. */
export const creased = (g: BufferGeometry, angle = 0.62) => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return toCreasedNormals(g, angle); };
const made = (at: number[], index: number[], angle?: number) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); return creased(g, angle); };

/** Rings of points around the upright, from the top down, closed above, and below if there is a `bottom`. A ring gives the distance and height at a corner. */
function rings(sides: number, list: readonly ((k: number, a: number) => readonly [number, number])[], angles: (k: number) => number, top: number, bottom: number | null, angle?: number) {
  const at = [0, top, 0], index: number[] = [], last = 1 + sides * list.length;
  for (const ring of list) for (let k = 0; k < sides; k++) { const a = angles(k), [r, y] = ring(k, a); at.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  if (bottom !== null) at.push(0, bottom, 0);
  for (let k = 0; k < sides; k++) {
    const l = (k + 1) % sides; index.push(0, 1 + l, 1 + k);
    for (let n = 0; n + 1 < list.length; n++) { const a = 1 + n * sides + k, b = 1 + n * sides + l; index.push(a, b, a + sides, b, b + sides, a + sides); }
    if (bottom !== null) index.push(last, last - sides + k, last - sides + l);
  }
  return made(at, index, angle);
}

/** A piece of a broken floe, about 1 across: an uneven outline, a worn upper edge and a slanted break. One that is `afloat` has no underside. */
export function plate(seed: number, sides: number, thick: number, afloat = false) {
  const r = (k: number) => 0.36 + 0.22 * hash(k, seed), t = thick / 2, tilt = (k: number, a: number) => Math.cos(a + seed) * thick * 0.12 + (hash(k, seed, 4) - 0.5) * thick * 0.16;
  return rings(sides, [(k, a) => [r(k) * 0.86, t + tilt(k, a)], (k, a) => [r(k), t * 0.6 + tilt(k, a)], (k) => [r(k) * (0.8 + 0.26 * hash(k, seed, 2)), -t]], (k) => ((k + (hash(k, seed, 1) - 0.5) * 0.75) / sides) * Math.PI * 2, t * 1.06, afloat ? null : -t, 0.5);
}

/** Pancake ice, about 1 across: round from knocking against its neighbours, with a raised rim. */
export function pancake(seed: number) {
  const r = (a: number) => 0.46 + 0.03 * Math.sin(a * 2 + seed) + 0.025 * Math.sin(a * 5 + seed * 3), rim = (a: number) => 0.075 + 0.025 * Math.sin(a * 3 + seed * 2);
  return rings(11, [(_, a) => [r(a) * 0.74, 0.03], (_, a) => [r(a) * 0.93, rim(a)], (_, a) => [r(a) * 0.95, -0.09]], (k) => (k / 11) * Math.PI * 2, 0.025, null, 1);
}

/** Pushes what sticks out of a flat cut back onto it: a fracture. */
function cut(p: Vector3, way: Vector3, far: number) { const out = p.dot(way) - far; if (out > 0) p.addScaledVector(way, -out); return p; }

/** An angular lump, about 1 across, cut by a few breaks. More `detail` gives cleaner edges. */
export function chunk(seed: number, detail = 1) {
  const g = new IcosahedronGeometry(0.62, detail), p = g.attributes.position!, v = new Vector3(), cuts = Array.from({ length: 7 }, (_, n) => {
    const y = 1 - (2 * (n + 0.5)) / 7, a = n * 2.4 + hash(n, seed) * 1.3, r = Math.sqrt(1 - y * y); return { way: new Vector3(Math.cos(a) * r, y + (hash(n, seed, 1) - 0.5) * 0.5, Math.sin(a) * r).normalize(), far: 0.28 + 0.2 * hash(n, seed, 2) };
  });
  // Cut again and again, so corners come to lie where the breaks meet.
  for (let n = 0; n < p.count; n++) { v.fromBufferAttribute(p, n); for (let k = 0; k < 6; k++) for (const c of cuts) cut(v, c.way, c.far); p.setXYZ(n, v.x, v.y, v.z); }
  return creased(g, 0.45);
}

/** One standing block: a few uneven upright breaks with worn corners, and a sloping top. It goes from -1 up to `high`. */
function block(seed: number, x: number, z: number, wide: number, high: number, slope: number, at: number[], index: number[]) {
  const SIDES = 12, ROWS = [0, 0.32, 0.66, 0.95, 1, 1], first = at.length / 3, faces = 4 + (seed % 2), lean = hash(seed, 1) * 6.28, flat = 0.72 + 0.28 * hash(seed, 2), turn = hash(seed, 3) * 6.28, tilt = hash(seed, 4) * 6.28;
  const way = Array.from({ length: faces }, (_, n) => ((n + (hash(n, seed, 5) - 0.5) * 0.7) / faces) * 6.28), far = way.map((_, n) => 0.62 + 0.3 * hash(n, seed, 6)), taper = way.map((_, n) => 0.5 * (hash(n, seed, 7) - 0.2));
  ROWS.forEach((u, j) => { for (let k = 0; k < SIDES; k++) {
    const a = (k / SIDES) * 6.2832; let r = 0.98; for (let n = 0; n < faces; n++) { const c = Math.cos(a - way[n]!); if (c > 0.05) r = Math.min(r, (far[n]! - taper[n]! * (u - 0.3)) / c); }
    // The rim is worn, more on one side than on the other. A shallow undercut runs around the foot.
    r = wide * (r + (value(k * 0.8 + 3, u * 3.5, seed) - 0.5) * 0.16 - (j === 4 ? 0.1 + 0.08 * hash(k, seed, 8) : j === 5 ? 0.45 : 0) + 0.12 * (1 - smooth(0, 0.3, u)));
    const px = Math.cos(a) * r, pz = Math.sin(a) * r * flat, qx = px * Math.cos(turn) - pz * Math.sin(turn), qz = px * Math.sin(turn) + pz * Math.cos(turn), over = (qx * Math.cos(tilt) + qz * Math.sin(tilt)) * slope * smooth(0.3, 1, u);
    const y = -1 + (high + 1) * (u - (j === 3 ? 0.02 : 0)) + over + (j === 4 ? 0.02 : j === 5 ? 0.055 : 0) * wide + (value(k * 0.9, 5, seed) - 0.5) * 0.07 * wide * smooth(0.7, 1, u);
    at.push(x + qx + Math.cos(lean) * 0.12 * u * u, y, z + qz + Math.sin(lean) * 0.12 * u * u);
    const n = first + j * SIDES + k, l = first + j * SIDES + ((k + 1) % SIDES); if (j + 1 < ROWS.length) index.push(n, n + SIDES, l, l, n + SIDES, l + SIDES); else index.push(n, first + ROWS.length * SIDES, l);
  } });
  const top = [0, 0, 0]; for (let k = 0; k < SIDES; k++) for (let n = 0; n < 3; n++) top[n]! += at[(first + (ROWS.length - 1) * SIDES + k) * 3 + n]! / SIDES; at.push(...top);
}

/** A serac, 2 high around its middle and about 1 from its axis at most: one tall block with lower ones that have split off it. `broken` ends in a steep break. */
export function serac(seed: number, broken: boolean) {
  const at: number[] = [], index: number[] = [], a = hash(seed, 21) * 6.28, b = a + 1.7 + 1.6 * hash(seed, 22);
  block(seed, Math.cos(a) * -0.16, Math.sin(a) * -0.16, 0.74, broken ? 0.6 : 0.92, broken ? 0.75 : 0.3, at, index);
  block(seed + 1, Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.5, 0.05 + 0.5 * hash(seed, 23), 0.45, at, index);
  block(seed + 2, Math.cos(b) * 0.5, Math.sin(b) * 0.5, 0.4, -0.45 + 0.35 * hash(seed, 24), 0.6, at, index);
  return made(at, index, 0.5);
}
