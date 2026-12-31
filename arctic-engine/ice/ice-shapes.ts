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
  const g = rings(sides, [(k, a) => [r(k) * 0.86, t + tilt(k, a)], (k, a) => [r(k), t * 0.6 + tilt(k, a)], (k) => [r(k) * (0.88 + 0.12 * hash(k, seed, 2)), -t]], (k) => ((k + (hash(k, seed, 1) - 0.5) * 0.75) / sides) * Math.PI * 2, t * 1.06, afloat ? null : -t, 0.65);
  // A break is one plane between two corners. Without this the line across each of its squares would show.
  const n = g.attributes.normal!, each = afloat ? 5 : 6, one = new Vector3(), two = new Vector3();
  for (let k = 0; k < sides; k++) for (const quad of [1, 3]) { const from = (k * each + quad) * 3; one.set(0, 0, 0); for (let c = 0; c < 6; c++) one.add(two.fromBufferAttribute(n, from + c)); one.normalize(); for (let c = 0; c < 6; c++) n.setXYZ(from + c, one.x, one.y, one.z); }
  return g;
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

/** Soft union of two distances: ice that has melted together. */
const melted = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };

/**
 * What is left of a serac or a small berg: about 1 high above the snow, which lies at 0, and about as wide. A few uneven lobes have melted together, the
 * sea has eaten into the foot, pieces have broken out of it, and `low` ones are worn down to a hump. The attribute `deep` is above zero in
 * hollows and fresh breaks, where the ice is blue, and below zero where the weather has turned it white.
 */
export function remnant(seed: number, low = false, detail = 4) {
  const rnd = (n: number, salt: number) => hash(n, seed, salt), turn = rnd(0, 1) * 6.28, lobes = [0, 1, 2, 3].map((n) => {
    // The first is the highest. The others lean on it, or have parted from it.
    const a = turn + n * 2.1 + rnd(n, 2), out = n ? 0.2 + 0.2 * rnd(n, 3) : 0.08, top = n ? (low ? 0.3 : 0.24) + (low ? 0.35 : 0.52) * rnd(n, 4) : low ? 0.72 : 0.94, way = a + (rnd(n, 5) - 0.5) * 2, lean = 0.05 + 0.2 * rnd(n, 6);
    return { x: Math.cos(a) * out, z: Math.sin(a) * out, top, r: n ? 0.2 + 0.12 * rnd(n, 7) : 0.3, lx: Math.cos(way) * lean, lz: Math.sin(way) * lean, slope: 0.4 + 0.7 * rnd(n, 8), to: rnd(n, 9) * 6.28 };
  });
  const bites = [0, 1, 2].map((n) => { const a = turn + 1 + n * 2.3 + rnd(n, 10), r = 0.13 + 0.12 * rnd(n, 11); return { x: Math.cos(a) * 0.42, y: 0.25 + 0.5 * rnd(n, 12), z: Math.sin(a) * 0.42, r }; });
  const breaks = [0, 1].map((n) => { const a = turn + 2.6 + n * 2.7 + rnd(n, 13); return { way: new Vector3(Math.cos(a), 0.25 + 0.5 * rnd(n, 14), Math.sin(a)).normalize(), far: 0.36 + 0.1 * rnd(n, 15) }; });
  const inside = (x: number, y: number, z: number) => {
    const a = Math.atan2(z, x), foot = 0.08 * Math.exp(-(((y - 0.09) / 0.07) ** 2)) * (0.4 + value(a * 1.3 + 9, 1, seed));
    let d = Math.hypot(x * 0.9, (y + 0.12) * 3.4, z) - 0.5;
    for (const l of lobes) {
      const t = Math.max(0, y), dx = x - l.x - l.lx * t, dz = z - l.z - l.lz * t, side = Math.hypot(dx, dz) - l.r * (1.32 - 0.62 * t / l.top), over = (y - l.top + (dx * Math.cos(l.to) + dz * Math.sin(l.to)) * l.slope) * 0.8;
      d = melted(d, side > -0.07 && over > -0.07 ? Math.hypot(side + 0.07, over + 0.07) - 0.07 : Math.max(side, over), 0.07);
    }
    d += foot + (value(a * 1.6 + 20, y * 4.2, seed + 1) - 0.5) * 0.1 + (value(x * 7 + 30, y * 7 + z * 7 + 30, seed + 2) - 0.5) * 0.055;
    for (const b of bites) d = -melted(-d, Math.hypot(x - b.x, (y - b.y) * 0.8, z - b.z) - b.r, 0.05);
    return d;
  };
  const g = new IcosahedronGeometry(1, detail), p = g.attributes.position!, found = new Map<string, number>(), at: number[] = [], index: number[] = [], fresh: number[] = [], v = new Vector3();
  for (let n = 0; n < p.count; n++) {
    v.fromBufferAttribute(p, n); const name = v.toArray().map((c) => Math.round(c * 1e4)).join(' '); let k = found.get(name);
    if (k === undefined) {
      found.set(name, k = found.size); v.y += 0.22 * (1 - v.y * v.y); v.normalize();
      let r = 1.3; while (r > 0.05 && inside(v.x * r, 0.2 + v.y * r, v.z * r) > 0) r -= 0.02;
      for (let step = 0.01; step > 1e-3; step /= 2) r += inside(v.x * r, 0.2 + v.y * r, v.z * r) > 0 ? -step : step;
      v.multiplyScalar(r); let cutting = 0; for (const b of breaks) { const out = v.dot(b.way) - b.far; if (out > 0) { v.addScaledVector(b.way, -out); cutting = 1; } }
      at.push(v.x, Math.max(-0.16, v.y + 0.2), v.z); fresh.push(cutting);
    }
    index.push(k);
  }
  // What lies in the snow is left out.
  for (let n = index.length - 3; n >= 0; n -= 3) if ([0, 1, 2].every((k) => at[index[n + k]! * 3 + 1]! < -0.1)) index.splice(n, 3);
  // Hollow or round: how a point lies against its neighbours.
  const mean = new Float32Array(at.length), many = new Uint8Array(fresh.length), deep = new Float32Array(fresh.length), shape = new BufferGeometry();
  for (let n = 0; n < index.length; n += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const from = index[n + a]!, to = index[n + b]!; many[from]!++; for (let k = 0; k < 3; k++) mean[from * 3 + k]! += at[to * 3 + k]!; }
  for (let n = 0; n < deep.length; n++) {
    const x = at[n * 3]!, y = at[n * 3 + 1]! - 0.2, z = at[n * 3 + 2]!, l = Math.hypot(x, y, z), m = many[n]! || 1, hollow = ((mean[n * 3]! / m - x) * x + (mean[n * 3 + 1]! / m - y - 0.2) * y + (mean[n * 3 + 2]! / m - z) * z) / l;
    deep[n] = Math.max(-1, Math.min(1, hollow * 26 - 0.45 + fresh[n]! * 0.75));
  }
  shape.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); shape.setAttribute('deep', new BufferAttribute(deep, 1)); shape.setIndex(index);
  return creased(shape, 0.75);
}
