/** What lies around the course: mountains, and a landmark for each part of the lap, so you know where you are. Nothing here can be hit. */
import { BufferAttribute, BufferGeometry, Color, Euler, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector2, Vector3, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bank, LENGTH, nearest, pointAt } from '../sim/pack-ice.ts';
import { COLLAPSES } from '../sim/calving.ts';
import type { Slab } from './collapse.ts';
import { iceMaterial } from './ice.ts';
import { mountains } from './mountain.ts';
import { boulder, heap } from './rocks.ts';
import { Air, type Flight } from './air.ts';

/** Parts of the lap with a landmark, all on the left, which is the outside. */
const GLACIER = [0.262, 0.412] as const, CLIFFS = [0.492, 0.628] as const, TUNNEL = [0.694, 0.719] as const;
/** Where seals rest: place on the lap, side, how many. The broken ice leaves these places free. */
const SEALS = [[0.022, 1, 3], [0.185, -1, 4], [0.255, 1, 2], [0.437, 1, 4], [0.59, 1, 3], [0.76, 1, 3], [0.985, -1, 3]] as const;
/** Where walruses lie: place on the lap, side, how many. */
const WALRUSES = [[0.888, -1, 7], [0.9, 1, 6]] as const;
export const sealsNear = (s: number, side: number) => SEALS.some(([part, way]) => way === side && Math.abs(part * LENGTH - s) < 5.5) || WALRUSES.some(([part, way]) => way === side && Math.abs(part * LENGTH - s) < 9);
/** Whether a landmark stands here, so no iceberg can be put in it. */
export const isBuilt = (x: number, z: number) => { const p = nearest(x, z), part = p.s / LENGTH; return p.far < 95 && ((p.side < 0 && [GLACIER, CLIFFS].some(([a, b]) => part > a - 0.03 && part < b + 0.03)) || (p.far < 48 && part > TUNNEL[0] - 0.02 && part < TUNNEL[1] + 0.02)); };

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const value = (x: number, y: number, s = 0) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };

/** Joins rows of points. The front is on the right of someone who walks along the rows, or on the left with `turned`. */
export function surface(at: number[], wide: number, long: number, flat: boolean, turned = false) {
  const index: number[] = [];
  for (let i = 0; i < long; i++) for (let j = 0; j < wide; j++) { const a = i * (wide + 1) + j, b = a + wide + 1; index.push(...(turned ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
  let g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index);
  if (flat) g = g.toNonIndexed();
  g.computeVertexNormals(); return g;
}

/** A wall along the left bank: up from the ice, over the top and down again behind. */
function wall([from, to]: readonly [number, number], step: number, up: number, top: number, shape: (s: number, u: number, rise: number) => { out: number; high: number }, height: number, back: number) {
  const s0 = from * LENGTH, s1 = to * LENGTH, N = Math.round((s1 - s0) / step), at: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= up + top; j++) {
    const s = s0 + ((s1 - s0) * i) / N, end = Math.min(1, Math.min(i, N - i) / (N * 0.2)), rise = Math.sqrt(end * (2 - end)) * (0.78 + 0.34 * value(s * 0.05, 3)), foot = bank(s, -1).edge + 3.6;
    const face = Math.min(1, j / up), over = Math.max(0, (j - up) / top), k = shape(s, face, rise);
    const y = -1 + (height * rise + 1) * face + k.high * rise * face + over * (1 - over) * height * 0.8 * rise - (height * rise + 4) * Math.max(0, over - 0.55) / 0.45 * (over > 0.55 ? 1 : 0);
    const p = pointAt(s, -(foot + k.out + (1 - rise) * 3 + over * back)); at.push(p.x, y, p.z);
  }
  return { at, wide: up + top, long: N, s0, step: (s1 - s0) / N };
}
/** A piece of a wall: some of its rows, and some of the points in each. */
function piece(w: ReturnType<typeof wall>, i0: number, i1: number, j0: number, j1: number, move?: (i: number, j: number, p: [number, number, number]) => [number, number, number]) {
  const at: number[] = [];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const n = (i * (w.wide + 1) + j) * 3, p: [number, number, number] = [w.at[n]!, w.at[n + 1]!, w.at[n + 2]!]; at.push(...(move ? move(i, j, p) : p)); }
  return surface(at, j1 - j0, i1 - i0, true);
}
/** The front of a glacier: tall columns with cracks between them, leaning out where the water has eaten the foot away. */
const glacier = () => wall(GLACIER, 0.55, 13, 7, (s, u) => {
  // Vary the widths of seracs and continue deep fissures vertically through the face.
  const c = s / 3.8 + value(s * 0.075, 2, 5) * 1.4 + (value(s * 0.17, u * 2.1, 5) - 0.5) * 0.32;
  const column = Math.floor(c), gap = Math.abs(c - column - 0.5) * 2, fissure = smooth(0.57, 0.96, gap);
  const fracture = value(s * 0.65, u * 5, 2), undercut = 1.8 * (1 - smooth(0, 0.24, u));
  return { out: hash(column, 1) * 2.6 + fissure * (1.1 + 1.7 * hash(column, 6)) + fracture * 0.75 + undercut,
    high: (hash(column, 2) - 0.35) * 6 * u - fissure * 2.1 * smooth(0.32, 1, u) };
}, 15, 46);
/**
 * Dark cliffs: beds of rock on each other, cut by upright joints into blocks that stand out or have fallen out. Where a bed draws back lies a ledge.
 * The rows and columns of points run along the edges of the blocks, so these are straight, and worn by a narrow slope of their own.
 */
function cliffs() {
  const SHAPES = [2, 9, 15].map((n) => boulder(n));
  const s0 = CLIFFS[0] * LENGTH, s1 = CLIFFS[1] * LENGTH, HEIGHT = 21, TOP = 9, BACK = 30, at: number[] = [], stones: { shape: BufferGeometry; at: Matrix4 }[] = [];
  const along: { s: number; joint: number }[] = [], up: { y: number; bed: number; part: number }[] = [];
  for (let s = s0, joint = 0; s < s1; joint++) { const wide = 0.9 + 2.3 * hash(joint, 11) ** 1.4; for (const f of [0.05, 0.36, 0.66, 0.95]) along.push({ s: Math.min(s1, s + wide * f), joint }); s += wide; }
  for (let y = 0, bed = 0; y < 1; bed++) { const thick = (0.55 + 1.9 * hash(bed, 12) ** 1.6) / HEIGHT; for (const f of [0.04, 0.5, 0.96]) up.push({ y: Math.min(1, y + thick * f), bed, part: f }); y += thick; }
  const long = along.length - 1, wide = up.length - 1 + TOP;
  along.forEach(({ s, joint }, i) => {
    const end = Math.min(1, Math.min(i, long - i) / (long * 0.2)), rise = Math.sqrt(end * (2 - end)) * (0.78 + 0.34 * value(s * 0.05, 3)), foot = bank(s, -1).edge + 3.6;
    // Bays and buttresses, and here and there a chimney where the rock between two joints has gone.
    const bay = value(s * 0.075, 1) * 6 + value(s * 0.19, 2.5) * 2.2, fault = Math.floor(joint / 6 + hash(Math.floor(joint / 6), 15) * 0.5), chimney = hash(joint, 13) < 0.13 ? 1.3 + hash(joint, 14) * 1.4 : 0, crest = (value(s * 0.11, 8) - 0.4) * 8 + hash(joint, 3) * 1.5 + (hash(fault, 16) - 0.5) * 3;
    const pile = (1.6 + 3.8 * value(s * 0.1, 21) + chimney) * rise; let back = 0, last = -1, y = 0, out = 0;
    for (const { y: v, bed, part } of up) {
      // Beds are not level, are moved up or down along faults, and draw back by more in one place than in another.
      if (bed !== last) { if (last >= 0) back += 0.03 + 3.4 * smooth(0.56, 0.86, value(s * 0.13 + bed * 3.7, bed * 1.9, 5)) * (0.35 + hash(joint >> 1, bed, 6)); last = bed; }
      const group = hash(joint, bed, 1) < 0.4 ? joint - 1 : joint, block = (hash(group, bed, 2) - 0.5) * 0.9 + (hash(joint, Math.floor((bed + joint % 3) / 4), 4) - 0.5) * 1.7;
      y = -1 + (HEIGHT * rise + 1) * v + (crest + (value(s * 0.06, 6) - 0.5) * 3) * rise * v + (hash(fault, 17) - 0.5) * 2.4 * rise * Math.min(1, v * 6) * Math.min(1, (1 - v) * 6); out = 3.4 + back + bay * v + chimney * (0.5 + 0.5 * v) - block + (value(s * 1.4, y * 1.4, 7) - 0.5) * 0.22 + (part === 0.5 ? -0.07 : 0);
      // Fallen stone and snow lie against the foot at the slope at which they come to rest.
      const lies = (pile - y) * 1.35 + (value(s * 0.8, y * 0.9, 17) - 0.5) * 0.5; if (y < pile) out = Math.max(0.1, out - Math.max(0, lies));
      const p = pointAt(s, -(foot + out + (1 - rise) * 3)); at.push(p.x, y, p.z);
    }
    for (let k = 1; k <= TOP; k++) {
      const f = k / TOP, p = pointAt(s, -(foot + out + (1 - rise) * 3 + f * BACK)), high = y + 0.25 + f * (1 - f) * HEIGHT * 0.75 * rise + (value(s * 0.2, k * 0.7, 9) - 0.5) * 0.9 * rise - (HEIGHT * rise + 5) * Math.max(0, f - 0.55) / 0.45; at.push(p.x, high, p.z);
    }
    // Blocks that came down, the largest at the bottom.
    if (rise > 0.4) for (let n = 0; n < 2; n++) {
      const f = hash(i, n, 31), size = (0.2 + 0.95 * hash(i, n, 32) ** 3) * (1.25 - f * 0.6), y = pile * (0.12 + 0.62 * f), p = pointAt(s, -(foot + 3.4 + bay * 0.1 + chimney * 0.5 - (pile - y) * 1.35 + 0.1)), q = new Quaternion().setFromEuler(new Euler(hash(i, n, 33) * 6, hash(i, n, 34) * 6, 0));
      if (3.4 - (pile - y) * 1.35 > size * 0.5) stones.push({ shape: SHAPES[(i + n) % 3]!, at: new Matrix4().compose(new Vector3(p.x, y + size * 0.1, p.z), q, new Vector3(size * 1.15, size * 0.9, size)) });
    }
  });
  const face = surface(at, wide, long, false); return mergeGeometries([face, heap(stones)])!;
}

/** The glacier in parts: what stays, and for each great collapse the front that comes down and the fresh ice behind it. */
function brokenGlacier() {
  const w = glacier(), EDGE = 14, stay: BufferGeometry[] = [], slabs: Slab[] = []; let from = 0;
  for (const { part: [a, b] } of COLLAPSES) {
    const i0 = Math.round((a * LENGTH - w.s0) / w.step), i1 = Math.round((b * LENGTH - w.s0) / w.step); stay.push(piece(w, from, i0, 0, w.wide), piece(w, i0, i1, EDGE, w.wide)); from = i1;
    slabs.push({ front: piece(w, i0, i1, 0, EDGE), scar: piece(w, i0, i1, 0, EDGE, (i, j, p) => {
      // A hollow face, deepest in the middle; it meets the old front at both ends and the top behind the edge.
      const u = (i - i0) / (i1 - i0), v = j / EDGE, deep = smooth(0, 0.2, Math.min(u, 1 - u)), n = (i * (w.wide + 1) + EDGE) * 3, s = w.s0 + i * w.step, q = pointAt(s, 0), top = [w.at[n]!, w.at[n + 1]!, w.at[n + 2]!] as const;
      const flute = Math.floor(s / 2.3 + value(s * 0.3, v * 2, 4)), back = (1 - v) * (-2.4 + value(s * 0.35, v * 4, 8) * 1.8) + (v > 0 && v < 1 ? hash(flute, 3) * 1.5 + hash(i, j, 6) * 0.45 - Math.sin(v * 3.14) * 1.2 : 0), y = -1 + (top[1] + 1) * v;
      // Left of the course is along (tz, -tx).
      const to = [top[0] - q.tz * back, y, top[2] + q.tx * back] as const, k = Math.max(0.03, deep);
      return [p[0] + (to[0] - p[0]) * k, p[1] + (to[1] - p[1]) * k, p[2] + (to[2] - p[2]) * k];
    }) });
  }
  stay.push(piece(w, from, w.long, 0, w.wide));
  return { stay: mergeGeometries(stay)!, slabs };
}

/** A hill of ice that the channel runs through. */
function tunnel() {
  const N = 30, M = 30, s0 = TUNNEL[0] * LENGTH, s1 = TUNNEL[1] * LENGTH, at: number[] = [], arch = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v));
  for (let i = -1; i <= N + 1; i++) for (let j = 0; j <= M; j++) {
    // The first and last row lie on the inside too, so the ends are closed.
    const n = Math.max(0, Math.min(N, i)), s = s0 + ((s1 - s0) * n) / N, a = (j / M) * Math.PI, side = -Math.cos(a) < 0 ? -1 : 1, lump = value(s * 0.35 + 7, a * 3.2, 2) + value(s * 0.9, a * 8, 4) * 0.4, skin = i < 0 || i > N ? 0 : 1, mouth = 1 - Math.min(1, Math.min(n, N - n) / 6);
    const half = bank(s, side).edge + 0.9 + lump * 0.7 + mouth * 0.7 + skin * (3.5 + 4.5 * (1 - mouth) + lump * 3), high = 6.2 + 3.4 * Math.sin(a) - lump * 0.9 + mouth * 0.8 + skin * (1.6 + 2.6 * (1 - mouth) + lump * 2.6);
    const p = pointAt(s, half * arch(-Math.cos(a))); at.push(p.x, -1.2 + (high + 1.2) * Math.sqrt(Math.sin(a) + 1e-9), p.z);
  }
  const shell = surface(at, M, N + 2, true, true), inside: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
    const s = s0 + ((s1 - s0) * i) / N, a = (j / M) * Math.PI, side = -Math.cos(a) < 0 ? -1 : 1, lump = value(s * 0.35 + 7, a * 3.2, 2) + value(s * 0.9, a * 8, 4) * 0.4, mouth = 1 - Math.min(1, Math.min(i, N - i) / 6);
    const p = pointAt(s, (bank(s, side).edge + 0.9 + lump * 0.7 + mouth * 0.7) * arch(-Math.cos(a))); inside.push(p.x, -1.2 + (7.4 + 3.4 * Math.sin(a) - lump * 0.9 + mouth * 0.8) * Math.sqrt(Math.sin(a) + 1e-9), p.z);
  }
  return mergeGeometries([shell, surface(inside, M, N, true)])!;
}

/** A ringed seal lying on its belly with its head up, 1.5 metres long, nose towards +z. */
function seal() {
  const body = new LatheGeometry([[0, -0.78], [0.05, -0.76], [0.09, -0.66], [0.17, -0.45], [0.26, -0.18], [0.29, 0.06], [0.25, 0.28], [0.18, 0.44], [0.135, 0.54], [0.135, 0.63], [0.12, 0.71], [0.07, 0.77], [0.045, 0.82], [0, 0.835]].map(([r, y]) => new Vector2(r, y)), 18);
  body.rotateX(Math.PI / 2);
  const p = body.attributes.position!;
  for (let n = 0; n < p.count; n++) { const z = p.getZ(n), y = p.getY(n), lift = Math.max(0, z - 0.2); p.setY(n, Math.max(-0.2, y * 0.86) + 0.2 + lift * lift * 0.95 + Math.max(0, -z - 0.55) * 0.35); }
  const fin = (x: number, y: number, z: number, turn: number, w: number, l: number) => { const g = new SphereGeometry(1, 10, 6); g.scale(w, 0.022, l); g.rotateY(turn); g.rotateZ(x > 0 ? -0.35 : 0.35); g.translate(x, y, z); return g; };
  const eye = (x: number) => { const g = new SphereGeometry(0.017, 8, 6); g.translate(x, 0.515, 0.742); return g; };
  const skin = mergeGeometries([body, fin(0.27, 0.1, 0.2, 0.7, 0.07, 0.17), fin(-0.27, 0.1, 0.2, -0.7, 0.07, 0.17), fin(0.06, 0.25, -0.78, 0.3, 0.06, 0.16), fin(-0.06, 0.25, -0.78, -0.3, 0.06, 0.16)])!; skin.computeVertexNormals();
  const eyes = mergeGeometries([eye(0.068), eye(-0.068)])!, all = mergeGeometries([skin, eyes])!;
  // Dark back, pale belly, black eyes.
  const q = all.attributes.position!, paint = new Float32Array(q.count * 3), last = skin.attributes.position!.count, c = new Color();
  for (let n = 0; n < q.count; n++) { const spots = value(q.getX(n) * 14, q.getZ(n) * 14, 3); c.set(0x4d5359).lerp(new Color(0xa39f96), smooth(0.28, 0.05, q.getY(n)) * 0.8 + smooth(0.62, 0.75, spots) * 0.35); if (n >= last) c.set(0x050607); paint.set([c.r, c.g, c.b], n * 3); }
  all.setAttribute('color', new BufferAttribute(paint, 3)); return all;
}

/** A walrus with a heavy neck, paired muzzle pads, curved ivory tusks and mottled skin. */
function walrus(variant: number) {
  const g = seal(), p = g.attributes.position!, c = g.attributes.color!, paint = new Color(), pale = new Color([0x9a7968, 0x856958, 0xa58474][variant]!);
  for (let n = 0; n < p.count; n++) {
    const x = p.getX(n), y = p.getY(n), z = p.getZ(n);
    const bulk = 1 + 0.48 * smooth(-0.7, -0.05, z) * (1 - smooth(0.55, 0.75, z));
    const neck = 1 + 0.25 * smooth(0.15, 0.44, z) * (1 - smooth(0.6, 0.77, z));
    const fold = 1 + 0.025 * Math.sin(z * 38 + x * 7) * smooth(0.08, 0.3, z) * (1 - smooth(0.53, 0.69, z));
    const head = smooth(0.42, 0.7, z), snout = 1 + 0.32 * smooth(0.66, 0.74, z) * (1 - smooth(0.8, 0.84, z));
    p.setXYZ(n, x * bulk * neck * fold * snout, y * (1 + (bulk - 1) * 0.7) + head * 0.13, z - head * 0.05);
    if (c.getX(n) > 0.002) {
      paint.set(0x594137).lerp(pale, value(x * 13, z * 15, 5) * 0.65 + smooth(0.3, 0.05, y) * 0.25);
      paint.multiplyScalar(0.94 + value(z * 38, x * 24, 8) * 0.1);
      c.setXYZ(n, paint.r, paint.g, paint.b);
    }
  }
  g.computeVertexNormals();
  // Keep the same indexed position/normal/uv/color layout as the shared seal.
  const coloured = (shape: BufferGeometry, colour: number) => {
    const col = new Color(colour), a = new Float32Array(shape.attributes.position!.count * 3);
    for (let n = 0; n < a.length; n += 3) a.set([col.r, col.g, col.b], n);
    shape.setAttribute('color', new BufferAttribute(a, 3)); return shape;
  };
  const pad = (side: number) => coloured(new SphereGeometry(1, 16, 10).scale(0.083, 0.068, 0.074).translate(side * 0.065, 0.535, 0.765), 0x927969);
  const nose = coloured(new SphereGeometry(1, 12, 8).scale(0.071, 0.032, 0.038).translate(0, 0.591, 0.805), 0x4c3b35);
  const tusk = (side: number) => {
    const t = new LatheGeometry([[0, -0.17], [0.008, -0.15], [0.015, -0.08], [0.021, 0.015], [0.024, 0.065], [0, 0.07]].map(([r, y]) => new Vector2(r, y)), 12);
    const q = t.attributes.position!;
    for (let n = 0; n < q.count; n++) {
      const down = Math.max(0, 0.07 - q.getY(n));
      q.setXYZ(n, q.getX(n) + side * (0.068 + down * 0.13), q.getY(n) + 0.482, q.getZ(n) + 0.788 - down * down * 1.15);
    }
    t.computeVertexNormals(); return coloured(t, 0xe2d4b8);
  };
  // Deform the assembled geometry, including the tusks and muzzle, so the facial features
  // follow the head instead of floating when the animal rests lower or turns its neck.
  const result = mergeGeometries([g, pad(-1), pad(1), nose, tusk(-1), tusk(1)])!, pos = result.attributes.position!;
  const lift = [0, -0.15, 0.065][variant]!, yaw = [0, -0.12, 0.29][variant]!;
  for (let n = 0; n < pos.count; n++) {
    const x = pos.getX(n), y = pos.getY(n), z = pos.getZ(n), neckBlend = smooth(0.25, 0.65, z);
    const a = yaw * neckBlend, forward = z - 0.32;
    pos.setXYZ(n, x * Math.cos(a) + forward * Math.sin(a), y + lift * neckBlend, 0.32 + forward * Math.cos(a) - x * Math.sin(a));
  }
  result.computeVertexNormals(); return result;
}

export class Land {
  readonly root = new Group();
  /** The glacier and the cliffs, from which ice falls. */
  readonly walls: Mesh[];
  readonly slabs: Slab[]; /** Old ice of the glacier. */ readonly old: Material;
  private readonly air: Air;

  constructor(noise: Texture, ground: (x: number, z: number) => number) {
    const rock = iceMaterial(noise, { light: 0x776f67, deep: 0x2c2b2a, glow: 0, rough: 0.65, snow: 1, geology: 'rock' });
    const blue = iceMaterial(noise, { light: 0xa6dcee, deep: 0x286d91, glow: 0.09, snow: 0.95, geology: 'glacier' }), old = iceMaterial(noise, { light: 0xd3e8ef, deep: 0x4984a1, glow: 0.06, snow: 1, geology: 'glacier' }), broken = brokenGlacier();
    this.slabs = broken.slabs; this.old = old;
    const show = (g: BufferGeometry, m: Material, shadow = true) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = shadow; this.root.add(o); return o; };
    this.root.add(mountains(noise)); this.walls = [show(broken.stay, old), show(cliffs(), rock)]; show(tunnel(), blue);

    // Seals, each turned a little towards the water.
    let seed = 11; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const places: Matrix4[] = [], up = new Vector3(0, 1, 0);
    for (const [part, side, count] of SEALS) for (let n = 0; n < count; n++) {
      const s = part * LENGTH + (n - (count - 1) / 2) * 2.3 + random() * 0.8, p = pointAt(s, side * (bank(s, side).edge + 2.3 + random() * 1.8)), size = 0.95 + random() * 0.35;
      places.push(new Matrix4().compose(new Vector3(p.x, ground(p.x, p.z) - 0.2, p.z), new Quaternion().setFromAxisAngle(up, Math.atan2(p.tz * side, -p.tx * side) + (random() - 0.5) * 1.9), new Vector3(size, size, size)));
    }
    const seals = new InstancedMesh(seal(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), places.length); places.forEach((m, n) => seals.setMatrixAt(n, m)); seals.castShadow = seals.receiveShadow = true; this.root.add(seals);
    const herd: Matrix4[][] = [[], [], []];
    for (const [part, side, count] of WALRUSES) for (let n = 0; n < count; n++) { const s = part * LENGTH + (n - (count - 1) / 2) * 2.1 + random() * 0.8, p = pointAt(s, side * (bank(s, side).edge + 2.8 + (n % 2) * 2.6 + random())), size = 1.75 + random() * 0.6; const variant = (n + (side > 0 ? 1 : 0)) % 3; herd[variant]!.push(new Matrix4().compose(new Vector3(p.x, ground(p.x, p.z) - 0.28, p.z), new Quaternion().setFromAxisAngle(up, Math.atan2(p.tz * side, -p.tx * side) + (random() - 0.5) * 2.4), new Vector3(size * (variant === 2 ? 1.12 : 1), size, size * (variant === 1 ? 1.12 : 1)))); }
    // Three bounded instanced morphologies; reuse the existing material and preserve placement RNG consumption.
    const walrusSkin = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    herd.forEach((poses, variant) => {
      const walruses = new InstancedMesh(walrus(variant), walrusSkin, poses.length);
      poses.forEach((m, n) => walruses.setMatrixAt(n, m)); walruses.castShadow = walruses.receiveShadow = true; this.root.add(walruses);
    });

    // Gulls: most of them around the cliffs, where they nest.
    const flights: Flight[] = [];
    for (const [part, side, count, high] of [[0.53, -20, 11, 14], [0.59, -24, 12, 17], [0.33, -16, 5, 17], [0.08, 6, 4, 11], [0.86, -4, 5, 12]] as const) for (let n = 0; n < count; n++) { const p = pointAt(part * LENGTH, side); flights.push({ x: p.x + (random() - 0.5) * 22, z: p.z + (random() - 0.5) * 22, r: 7 + random() * 15, y: high + (random() - 0.5) * 9, speed: (random() < 0.5 ? -1 : 1) * (6 + random() * 3), phase: random() * 6.3 }); }
    this.air = new Air(flights); this.root.add(this.air.root);
  }

  update(time: number, eye: Vector3, height: number) { this.air.update(time, eye, height); }
}
