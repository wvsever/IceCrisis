/** What lies around the course: mountains, and a landmark for each part of the lap, so you know where you are. Nothing here can be hit. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Points, Quaternion, ShaderMaterial, SphereGeometry, Vector2, Vector3, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bank, LENGTH, nearest, pointAt } from '../sim/track.ts';
import { COLLAPSES } from '../sim/calving.ts';
import type { Slab } from './collapse.ts';
import { iceMaterial } from './materials.ts';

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

/** Ridges with snow on them, far away behind the pack ice. Towards the sun lies the open sea. */
function mountains() {
  const N = 480, M = 34, at: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
    const a = ((i % N) / N) * Math.PI * 2, r = 285 + (j / M) * 330, x = Math.cos(a) * r, z = Math.sin(a) * r;
    let sum = 0, weight = 1, before = 1;
    for (let o = 0, f = 0.0062; o < 5; o++, f *= 2.1) { const n = (1 - Math.abs(value(x * f + 40, z * f + 90, o) * 2 - 1)) ** 2 * before; sum += n * weight; before = Math.min(1, n * 1.6); weight *= 0.52; }
    const off = Math.abs(Math.atan2(Math.sin(a - Math.atan2(-0.5, -0.55)), Math.cos(a - Math.atan2(-0.5, -0.55)))), open = smooth(0.35, 0.85, off);
    // Broad glacial valleys, asymmetric ridge systems and smaller spurs, rather than equal isolated peaks.
    const mass = value(x * 0.0038 + 17, z * 0.0038 - 13, 12), valley = 1 - 0.7 * smooth(0.63, 0.89, value(x * 0.009 + 25, z * 0.006 - 19, 16));
    const height = (sum * 63 + mass * 38 - 20) * smooth(0, 0.37, j / M) * (1 - 0.8 * smooth(0.8, 1, j / M)) * open * valley * (0.58 + 0.76 * value(Math.cos(a) * 3 + 9, Math.sin(a) * 3 + 9, 7));
    at.push(x, height - 2, z);
  }
  return surface(at, M, N, false);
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
/** Dark cliffs in steps of uneven width, so ledges with snow come and go. */
const cliffs = () => { const w = wall(CLIFFS, 1, 24, 7, (s, u) => {
  const steps = 6, v = u * steps + value(s * 0.07, 4) * 2.2 + value(s * 0.31, u * 3, 9) * 0.5, ledge = Math.floor(v), part = v - ledge, bay = value(s * 0.075, 1) * 7, width = (n: number) => 0.15 + 3.2 * smooth(0.45, 0.8, value(s * 0.16 + n * 3.7, n * 1.9, 5)), rib = Math.abs(value(s * 0.32, ledge * 0.35, 6) * 2 - 1);
  let out = width(ledge) * smooth(0.6, 1, part); for (let n = 0; n < ledge; n++) out += width(n);
  return { out: out + bay * u + (1 - rib) * 2.6 + hash(Math.floor(s / 1.7), Math.floor(v * 2)) * 1.1, high: (value(s * 0.11, 8) - 0.4) * 9 + hash(Math.floor(s / 2.4), 3) * 1.4 };
}, 21, 34); return piece(w, 0, w.long, 0, w.wide); };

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

/** A gull seen from any side: a body and two bent wings. The shader beats the wings. */
function gull() {
  const body = new SphereGeometry(1, 10, 8); body.scale(0.075, 0.07, 0.27);
  const wing = (k: number) => {
    const g = new BufferGeometry(), at = [[0, 0, 0.12], [0, 0, -0.1], [0.34, 0.07, 0.15], [0.34, 0.07, -0.05], [0.78, 0.02, -0.12], [0.1, 0, -0.3], [-0.1, 0, -0.3]].map(([x, y, z]) => [x! * k, y!, z!]);
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, 2, 1, 1, 2, 3, 3, 2, 4].flatMap((n) => at[n]!)), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(18), 2)); g.computeVertexNormals(); return g;
  };
  return mergeGeometries([body.toNonIndexed(), wing(1), wing(-1)])!;
}

export class Land {
  readonly root = new Group();
  /** The glacier and the cliffs, from which ice falls. */
  readonly walls: Mesh[];
  readonly slabs: Slab[]; /** Old ice of the glacier. */ readonly old: Material;
  private readonly time = { value: 0 };
  private readonly birds: InstancedMesh;
  private readonly flights: { x: number; z: number; r: number; y: number; speed: number; phase: number }[] = [];
  private readonly flakes: Points<BufferGeometry, ShaderMaterial>;

  constructor(noise: Texture, ground: (x: number, z: number) => number) {
    const rock = iceMaterial(noise, { light: 0x67625c, deep: 0x25292c, glow: 0, rough: 0.65, snow: 1, geology: 'rock' }), far = iceMaterial(noise, { light: 0x66717d, deep: 0x343e48, glow: 0, rough: 0.7, snow: 1, scale: 0.16, geology: 'rock' });
    const blue = iceMaterial(noise, { light: 0xa6dcee, deep: 0x286d91, glow: 0.09, snow: 0.95, geology: 'glacier' }), old = iceMaterial(noise, { light: 0xd3e8ef, deep: 0x4984a1, glow: 0.06, snow: 1, geology: 'glacier' }), broken = brokenGlacier();
    this.slabs = broken.slabs; this.old = old;
    const show = (g: BufferGeometry, m: Material, shadow = true) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = shadow; this.root.add(o); return o; };
    show(mountains(), far, false); this.walls = [show(broken.stay, old), show(cliffs(), rock)]; show(tunnel(), blue);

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
    for (const [part, side, count, high] of [[0.53, -20, 11, 14], [0.59, -24, 12, 17], [0.33, -16, 5, 17], [0.08, 6, 4, 11], [0.86, -4, 5, 12]] as const) for (let n = 0; n < count; n++) { const p = pointAt(part * LENGTH, side); this.flights.push({ x: p.x + (random() - 0.5) * 22, z: p.z + (random() - 0.5) * 22, r: 7 + random() * 15, y: high + (random() - 0.5) * 9, speed: (random() < 0.5 ? -1 : 1) * (6 + random() * 3), phase: random() * 6.3 }); }
    const white = new MeshStandardMaterial({ color: 0xf1f4f5, roughness: 0.8, side: DoubleSide }), time = this.time, birds = gull();
    white.onBeforeCompile = (s) => { s.uniforms.uTime = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float phase; uniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\n { float a = abs(position.x), beat = smoothstep(-.2, .5, sin(uTime * .9 + phase * 3.)); transformed.y += a * (.12 + sin(uTime * 9. + phase * 7. - a * 1.6) * .75 * beat); }'); };
    birds.setAttribute('phase', new InstancedBufferAttribute(new Float32Array(this.flights.map((f) => f.phase)), 1));
    this.birds = new InstancedMesh(birds, white, this.flights.length); this.birds.frustumCulled = false; this.root.add(this.birds);

    // Fine snow in the air around the camera; the shader wraps it around.
    const COUNT = 1400, at = new Float32Array(COUNT * 3); for (let n = 0; n < at.length; n++) at[n] = random();
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3));
    this.flakes = new Points(g, new ShaderMaterial({
      uniforms: { uTime: this.time, uEye: { value: new Vector3() }, uHeight: { value: 800 } }, transparent: true, depthWrite: false,
      vertexShader: `uniform float uTime, uHeight; uniform vec3 uEye; varying float a;
        void main(){ vec3 box = vec3(44., 16., 44.), p = position * box + vec3(uTime * 1.6 + sin(uTime * .7 + position.y * 20.) * .6, -uTime * .8, uTime * 1.1);
          p = mod(p - uEye + box * .5, box) - box * .5; vec4 v = viewMatrix * vec4(p + uEye, 1.); float d = length(p); a = .55 * smoothstep(1.5, 4., d) * (1. - smoothstep(14., 22., d));
          gl_Position = projectionMatrix * v; gl_PointSize = clamp(uHeight * .045 / max(.5, -v.z), 1., 7.); }`,
      fragmentShader: 'varying float a; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(1., 1., 1., a * (1. - r * 2.)); }',
    }));
    this.flakes.frustumCulled = false; this.flakes.renderOrder = 4; this.root.add(this.flakes);
  }

  update(time: number, eye: Vector3, height: number) {
    this.time.value = time; (this.flakes.material.uniforms.uEye!.value as Vector3).copy(eye); this.flakes.material.uniforms.uHeight!.value = height;
    this.flights.forEach((f, n) => {
      const a = f.phase + (time * f.speed) / f.r, turn = Math.sign(f.speed);
      at.set(f.x + Math.cos(a) * f.r, f.y + Math.sin(time * 0.4 + f.phase * 5) * 1.5, f.z + Math.sin(a) * f.r);
      // Along the circle, leaning inwards.
      way.setFromAxisAngle(Y, Math.atan2(-Math.sin(a) * turn, Math.cos(a) * turn)); this.birds.setMatrixAt(n, pose.compose(at, way.multiply(lean.setFromAxisAngle(Z, turn * 0.4)), one));
    });
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
const at = new Vector3(), one = new Vector3(1.5, 1.5, 1.5), way = new Quaternion(), lean = new Quaternion(), pose = new Matrix4(), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
