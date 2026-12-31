/**
 * The snow scooter in parts. Everything solid is one mesh with one material: what a part is made of is noted at its corners, and each part hangs on one
 * bone, so skis, springs and bars move without a draw call of their own. All scooters share these shapes; colour, number and lamps belong to the object that is drawn.
 */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, Euler, Matrix4, Quaternion, Sphere, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector3, type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node, type NodeFrame } from 'three/webgpu';
import { abs, attribute, clamp, cos, cross, float, Fn, fwidth, max, mix, normalize, normalWorld, positionGeometry, sin, smoothstep, step, texture, transformNormalToView, uniform, vec2, vec3 } from 'three/tsl';
import { SLOPES } from '../slopes.ts';

type P = readonly [number, number, number];
type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;

// ---- Measures, in metres. The nose points to +z, the ground is at 0. ----
/** The bones, in the order of the skeleton. */
export const BONES = ['chassis', 'lowL', 'lowR', 'highL', 'highR', 'shockL', 'shockR', 'hubL', 'hubR', 'bars', 'skid', 'idler', 'flap'] as const;
export type BoneName = (typeof BONES)[number];
/** The front suspension on the left: where the arms turn, how long they are across, and where the ball at their end is below that when it stands still. */
export const FRONT = { x: 0.2, low: 0.4, high: 0.56, z: 1.0, across: 0.36, down: 0.2, out: 0.06, /** Top of the shock. */ top: [0.16, 0.76, 0.98] as P, /** Its foot, as a part of the arm. */ foot: 0.72 } as const;
/** Where a ski stands on the ground. */
export const SKI = { x: FRONT.x + FRONT.across + FRONT.out, z: FRONT.z, half: 0.09 } as const;
export const SKID = { z: -0.5, /** Where the runners meet the snow, before and behind its middle. */ front: 0.45, back: -0.55, half: 0.26 } as const;
/** The bars turn around a column that leans towards the rider. Grips are given on the left. */
export const BARS = { at: [0, 1.0, 0.2] as P, tilt: -0.42, grip: [0.395, 0.2, -0.055] as P } as const;
/** Top of the running boards and how far out the middle of a foot stands. */
export const BOARD = { y: 0.365, x: 0.475 } as const;
/** The rear wheel inside the track, from the middle of the runners. */
export const IDLER = { y: 0.175, z: -0.64, r: 0.13 } as const;
export const FLAP = { y: 0.6, z: -1.55 } as const;

// ---- What a part is made of ----
/** Paint: 1 with the stripes of the hood, 2 plain, 3 the colour that stands out against it. */
interface Look { c: number; rough?: number; metal?: number; paint?: 0 | 1 | 2 | 3; /** How much snow stays on it, 0 to 1. */ snow?: number; /** 1 burns always, 0.5 is the brake light, 0.25 a screen. */ glow?: number }
const DARK: Look = { c: 0x1b2024, rough: 0.55, snow: 0.25 }, PAD: Look = { c: 0x0f1214, rough: 0.85, snow: 0.12 }, RUBBER: Look = { c: 0x0c0e0f, rough: 0.9, snow: 0.35 }, ALLOY: Look = { c: 0xaab2b6, rough: 0.34, metal: 0.9, snow: 0.55 }, STEEL: Look = { c: 0xb9c1c5, rough: 0.24, metal: 0.95, snow: 0.2 }, BLACK: Look = { c: 0x191d20, rough: 0.38, metal: 0.55, snow: 0.2 }, HOOD: Look = { c: 0xffffff, rough: 0.3, paint: 1, snow: 0.1 }, PAINT: Look = { c: 0xffffff, rough: 0.32, paint: 2, snow: 0.2 }, TRIM: Look = { c: 0xffffff, rough: 0.35, paint: 3, snow: 0.15 }, HOLE: Look = { c: 0x050607, rough: 0.9 };

// ---- Tools ----
const put = (g: BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1)));
const pipe = (points: readonly P[], r: number, steps = 12, round = 7, closed = false) => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p)), closed), steps, r, round, closed);
/** A straight round bar with closed ends. */
const rod = (a: P, b: P, r: number, r2 = r, round = 8) => { const p = new Vector3(...a), d = new Vector3(...b).sub(p), l = d.length(), g = new CylinderGeometry(r2, r, l, round, 1); g.translate(0, l / 2, 0); g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())); return g.translate(p.x, p.y, p.z); };
const both = <T>(make: (k: 1 | -1) => T) => [make(1), make(-1)];
const flip = (p: readonly P[], k: number) => p.map(([x, y, z]) => [x * k, y, z] as P);
/** A box with round edges. */
function pad(w: number, h: number, d: number, r: number, cut = 2) {
  const g = new BoxGeometry(w, h, d, cut * 2, cut * 2, cut * 2), p = g.attributes.position!, n = g.attributes.normal!, v = new Vector3(), c = new Vector3(), half = new Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // The cuts of the box are moved to the corners, where they are needed.
    for (const [axis, size, at] of [['x', w / 2, half.x], ['y', h / 2, half.y], ['z', d / 2, half.z]] as const) { const t = v[axis] / size, a = Math.abs(t), from = 1 / cut - 1e-3; v[axis] = Math.sign(t) * (a < from ? at * (a / from) : at + (r * (a - from)) / (1 - from)); }
    c.copy(v).clamp(half.clone().negate(), half); v.sub(c).normalize(); n.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
/** A smooth sheet: `f` for u and w from 0 to 1. `side` -1 mirrors it. `mark` gives places on the picture of the number. */
function sheet(f: (u: number, w: number) => P, N: number, M: number, side = 1, mark?: (u: number, w: number) => readonly [number, number]) {
  const at: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
    const [x, y, z] = f(i / N, j / M); at.push(x * side, y, z); uv.push(...(mark?.(i / N, j / M) ?? [-9, -9]));
    if (i < N && j < M) { const a = i * (M + 1) + j, b = a + M + 1; index.push(...(side > 0 ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(index); g.computeVertexNormals(); g.userData.marked = !!mark; return g;
}
/** Smooth lines through rows of numbers that never overshoot them; the first number of a row is the place. */
function through(rows: readonly (readonly number[])[]) {
  const n = rows.length, tilt = rows.map((r, k) => r.map((v, c) => { if (!k || k === n - 1) { const o = rows[k ? k - 1 : 1]!; return (o[c]! - v) / (o[0]! - r[0]!); } const a = rows[k - 1]!, b = rows[k + 1]!, p = (v - a[c]!) / (r[0]! - a[0]!), q = (b[c]! - v) / (b[0]! - r[0]!); return p * q <= 0 ? 0 : (2 * p * q) / (p + q); }));
  return (t: number) => {
    let k = 0; while (k < n - 2 && t > rows[k + 1]![0]!) k++;
    const a = rows[k]!, b = rows[k + 1]!, h = b[0]! - a[0]!, u = Math.max(0, Math.min(1, (t - a[0]!) / h)), u2 = u * u, u3 = u2 * u;
    return a.map((v, c) => v * (2 * u3 - 3 * u2 + 1) + tilt[k]![c]! * h * (u3 - 2 * u2 + u) + b[c]! * (3 * u2 - 2 * u3) + tilt[k + 1]![c]! * h * (u3 - u2));
  };
}
/**
 * A body from cross sections: rows of z and then x, y for each fold from the middle of the top around to the bottom. The folds are rounded by `r`.
 * `at` finds a place on the skin, `u` counting the folds, pushed out by `off`.
 */
function body(rows: readonly (readonly number[])[], r: number) {
  const line = through(rows), folds = (rows[0]!.length - 1) / 2;
  const corner = (row: number[], j: number) => [row[1 + j * 2]!, row[2 + j * 2]!] as const;
  const flat = (z: number, u: number): [number, number] => { const row = line(z), j = Math.max(0, Math.min(folds - 2, Math.floor(u))), a = corner(row, j), b = corner(row, j + 1), k = u - j; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
  /** Along the folds with their edges taken off. */
  const soft = (z: number, u: number): P => {
    const j = Math.round(u); if (j <= 0 || j >= folds - 1) return [...flat(z, u), z];
    const p = flat(z, j), a = flat(z, j - 1), b = flat(z, j + 1), la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, ka = Math.min(0.42, r / la), kb = Math.min(0.42, r / lb);
    if (u < j - ka || u > j + kb) return [...flat(z, u), z];
    const t = u < j ? 0.5 * (1 - (j - u) / ka) : 0.5 + 0.5 * ((u - j) / kb), s = 1 - t, x0 = p[0] + (a[0] - p[0]) * ka, y0 = p[1] + (a[1] - p[1]) * ka, x1 = p[0] + (b[0] - p[0]) * kb, y1 = p[1] + (b[1] - p[1]) * kb;
    return [s * s * x0 + 2 * s * t * p[0] + t * t * x1, s * s * y0 + 2 * s * t * p[1] + t * t * y1, z];
  };
  const at = (z: number, u: number, off = 0): P => {
    const p = soft(z, u); if (!off) return p;
    const e = 0.01, a = new Vector3(...soft(z, u + e)).sub(new Vector3(...soft(z, u - e))), b = new Vector3(...soft(z + e, u)).sub(new Vector3(...soft(z - e, u))), n = b.cross(a).normalize(); if (n.x * p[0] + n.y * 0.3 < 0 && n.y < 0.2) n.negate();
    return [p[0] + n.x * off, p[1] + n.y * off, p[2] + n.z * off];
  };
  /** The skin between two folds, on both sides. Points lie close together at the folds. */
  const skin = (z0: number, z1: number, u0: number, u1: number, N: number, fine = false, mark?: (z: number, u: number, k: number) => readonly [number, number]) => {
    const us: number[] = []; for (let j = u0; j < u1; j++) us.push(...(fine ? [0, 0.03, 0.08, 0.16, 0.5, 0.84, 0.92, 0.97] : [0, 0.08, 0.92]).map((k) => j + k)); us.push(u1);
    const M = us.length - 1; return both((k) => sheet((u, w) => at(z0 + (z1 - z0) * u, us[Math.round(w * M)]!), N, M, k, mark && ((u, w) => mark(z0 + (z1 - z0) * u, us[Math.round(w * M)]!, k))));
  };
  /** A piece that lies on the skin; `off` may change over it. */
  const patch = (z0: number, z1: number, u0: number, u1: number, off: number | ((a: number, b: number) => number), N = 4, M = 3) => both((k) => sheet((a, b) => at(z0 + (z1 - z0) * a, u0 + (u1 - u0) * b, typeof off === 'number' ? off : off(a, b)), N, M, k));
  return { at, skin, patch };
}
/** A flat end that closes a body at a place. */
const end = (b: ReturnType<typeof body>, z: number, u0: number, u1: number, N = 12) => both((k) => sheet((a, w) => { const p = b.at(z, u0 + (u1 - u0) * a); return [p[0] * w, p[1], z]; }, N, 1, k));

/** Collects parts for one mesh. Those that are too small to see from afar come last, so a shorter list of triangles leaves them out. */
class Heap {
  private readonly near: BufferGeometry[] = []; private readonly fine: BufferGeometry[] = [];
  add(bone: BoneName, look: Look, ...list: (BufferGeometry | BufferGeometry[])[]) { return this.keep(this.near, bone, look, list.flat()); }
  /** The same for small things. */
  small(bone: BoneName, look: Look, ...list: (BufferGeometry | BufferGeometry[])[]) { return this.keep(this.fine, bone, look, list.flat()); }
  private keep(to: BufferGeometry[], bone: BoneName, look: Look, list: BufferGeometry[]) {
    const c = new Color(look.c);
    for (const g of list) {
      const n = g.attributes.position!.count, fill = (size: number, v: readonly number[]) => { const a = new Float32Array(n * size); for (let i = 0; i < n; i++) a.set(v, i * size); return new BufferAttribute(a, size); };
      if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
      g.setAttribute('color', fill(4, [c.r, c.g, c.b, look.glow ?? 0])); g.setAttribute('look', fill(4, [look.rough ?? 0.5, look.metal ?? 0, look.paint ?? 0, look.snow ?? 0]));
      if (!g.userData.marked) g.setAttribute('uv', fill(2, [-9, -9]));
      const bones = new Uint16Array(n * 4), id = BONES.indexOf(bone); for (let i = 0; i < n; i++) bones[i * 4] = id;
      g.setAttribute('skinIndex', new BufferAttribute(bones, 4)); g.setAttribute('skinWeight', fill(4, [1, 0, 0, 0])); g.clearGroups(); g.morphAttributes = {}; to.push(g);
    }
    return this;
  }
  build() {
    const near = mergeGeometries([...this.near, ...this.fine])!, far = new BufferGeometry(); let count = 0; for (const g of this.near) count += g.index!.count;
    for (const [name, a] of Object.entries(near.attributes)) far.setAttribute(name, a);
    far.setIndex(new BufferAttribute(near.index!.array.slice(0, count), 1)); return { near, far };
  }
}

// ---- Shapes ----
/** Rows: z, then the middle of the top, the crest, the widest fold, the fold below it, the lower edge and the middle of the bottom. The sides end high where the arms of the skis come out. */
const hood = body([
  [-0.1, 0, 0.955, 0.11, 0.945, 0.225, 0.8, 0.235, 0.6, 0.27, 0.38, 0, 0.36],
  [0.2, 0, 1.02, 0.17, 1.005, 0.34, 0.82, 0.315, 0.62, 0.31, 0.37, 0, 0.34],
  [0.5, 0, 1.0, 0.215, 0.99, 0.42, 0.79, 0.375, 0.62, 0.33, 0.4, 0, 0.36],
  [0.78, 0, 0.935, 0.225, 0.925, 0.415, 0.73, 0.375, 0.635, 0.33, 0.565, 0, 0.55],
  [1.05, 0, 0.83, 0.205, 0.815, 0.35, 0.66, 0.325, 0.595, 0.28, 0.54, 0, 0.52],
  [1.3, 0, 0.7, 0.15, 0.68, 0.24, 0.575, 0.22, 0.53, 0.18, 0.485, 0, 0.47],
  [1.44, 0, 0.6, 0.085, 0.59, 0.13, 0.545, 0.12, 0.515, 0.09, 0.49, 0, 0.48],
  [1.48, 0, 0.545, 0.03, 0.543, 0.045, 0.535, 0.04, 0.525, 0.03, 0.515, 0, 0.512],
], 0.035);
const seat = body([
  [-1.3, 0, 0.79, 0.09, 0.78, 0.13, 0.735, 0.14, 0.63],
  [-1.24, 0, 0.865, 0.12, 0.85, 0.17, 0.785, 0.17, 0.62],
  [-1.05, 0, 0.885, 0.15, 0.87, 0.21, 0.79, 0.195, 0.61],
  [-0.75, 0, 0.845, 0.15, 0.835, 0.205, 0.765, 0.19, 0.61],
  [-0.3, 0, 0.845, 0.125, 0.835, 0.18, 0.765, 0.185, 0.61],
  [0.02, 0, 0.925, 0.1, 0.91, 0.16, 0.82, 0.2, 0.61],
], 0.05);
const tunnel = body([[-1.56, 0, 0.6, 0.27, 0.6, 0.3, 0.575, 0.3, 0.4], [-1.2, 0, 0.625, 0.285, 0.625, 0.312, 0.6, 0.312, 0.35], [0.45, 0, 0.625, 0.285, 0.625, 0.312, 0.6, 0.312, 0.35]], 0.02);
/** One ski from its pivot, sole at 0: the channel in the middle, the raised edge and the sole. The tip curls up. */
const SKIS = [[-0.56, 0.05, 0.05], [-0.48, 0.085, 0.008], [-0.3, 0.09, 0], [0.36, 0.09, 0], [0.52, 0.086, 0.03], [0.64, 0.076, 0.09], [0.72, 0.062, 0.16], [0.765, 0.045, 0.225], [0.775, 0.03, 0.25]] as const;
const ski = body(SKIS.map(([z, w, y]) => [z, 0, y + 0.018, w * 0.5, y + 0.018, w * 0.72, y + 0.042, w, y + 0.036, w * 0.95, y - 0.002, 0, y - 0.006]), 0.008), sole = through(SKIS);

const glassAt = (n: number, high: number): P => {
  const a = (n - 0.5) * 2.5, x = Math.sin(a) * 0.3, z = 0.4 + Math.cos(a) * 0.36, row = hood.at(z, 1), y = x > row[0] ? 0.9 : row[1] + 0.012, top = 1.385 - 0.13 * Math.abs(n * 2 - 1) ** 2.4, k = high;
  return [x * (1 - 0.1 * k), y + (top - y) * k, z - 0.33 * k + 0.05 * Math.sin(k * Math.PI)];
};
/** The screen in front of the bars. */
export const GLASS = sheet((a, b) => glassAt(a, b), 20, 5);

export const SOLID = (() => {
  const h = new Heap(), add = h.add.bind(h), small = h.small.bind(h);
  // The hood with its panels. A number stands on both flanks.
  add('chassis', HOOD, hood.skin(-0.1, 1.48, 0, 3, 28, true, (z, u, k) => [((z - 0.42) * -k) / 0.25 + 0.5, (1.47 - u) / 0.86 + 0.5]));
  add('chassis', DARK, hood.skin(-0.1, 1.48, 3, 5, 18), end(hood, -0.1, 0, 5));
  const lens = (from: number, to: number) => both((k) => sheet((a, b) => hood.at(from + (to - from) * a + 0.05 * (1 - b), 1.4 + 0.4 * b - 0.05 * a, 0.01), 4, 3, k));
  // Lamps behind a dark mask, with a bright line above them.
  add('chassis', { ...HOLE, rough: 0.12 }, hood.patch(1.06, 1.38, 1.1, 1.93, 0.005, 8, 4));
  add('chassis', { c: 0xe8f4ff, rough: 0.08, glow: 1 }, lens(1.105, 1.185), lens(1.205, 1.265));
  add('chassis', { c: 0xcfe6ff, rough: 0.08, glow: 1 }, hood.patch(1.09, 1.36, 1.17, 1.24, 0.01, 6, 1));
  // Two scoops on the hood, open to the front.
  const rise = (a: number, b: number) => 0.052 * Math.sin(Math.PI * Math.min(1, a * 0.5)) * Math.sin(Math.PI * b) ** 0.55 + 0.002;
  add('chassis', PAINT, hood.patch(0.66, 0.92, 0.28, 0.86, rise, 8, 8)); add('chassis', HOLE, both((k) => sheet((a, b) => hood.at(0.918, 0.28 + 0.58 * b, a * rise(1, b)), 1, 8, k)));
  small('chassis', DARK, both((k) => sheet((a, b) => { const p = hood.at(0.92, 0.3 + 0.54 * b, 0.022 + a * 0.006); return [p[0], p[1], p[2] + 0.003]; }, 1, 5, k)));
  // Openings in the flanks with blades in them, and a grille in the nose.
  add('chassis', HOLE, hood.patch(0.12, 0.62, 2.12, 2.86, 0.003, 8, 3), hood.patch(1.12, 1.4, 2.15, 2.85, 0.003, 6, 2));
  for (let n = 0; n < 5; n++) small('chassis', DARK, both((k) => sheet((a, b) => { const z = 0.17 + n * 0.093 + b * 0.05; return hood.at(z - (a - 0.5) * 0.045, 2.16 + 0.66 * a, 0.004 + 0.02 * b); }, 3, 2, k)));
  // A splitter along the lower edge.
  small('chassis', TRIM, both((k) => pipe(Array.from({ length: 12 }, (_, n) => { const p = hood.at(-0.06 + n * 0.066, 3.02, 0.004); return [p[0] * k, p[1], p[2]] as P; }), 0.007, 22, 5)));

  // Under the hood: the frame that carries the arms, and the belly.
  add('chassis', BLACK, put(pad(0.38, 0.3, 0.46, 0.05), 0, 0.46, 0.98), put(pad(0.54, 0.1, 0.72, 0.04), 0, 0.38, 0.38), both((k) => rod([k * 0.17, 0.33, 0.78], [k * 0.17, 0.33, 1.22], 0.024)));
  small('chassis', ALLOY, both((k) => [0.84, 1.13].flatMap((z) => [FRONT.low, FRONT.high].map((y) => rod([k * 0.185, y, z - 0.035], [k * 0.185, y, z + 0.035], 0.026, 0.026, 8)))).flat());
  // The bumper in front.
  add('chassis', BLACK, pipe([[-0.17, 0.4, 1.12], [-0.17, 0.42, 1.36], [-0.12, 0.45, 1.53], [0, 0.46, 1.57], [0.12, 0.45, 1.53], [0.17, 0.42, 1.36], [0.17, 0.4, 1.12]], 0.018, 22, 7)); small('chassis', BLACK, both((k) => rod([k * 0.09, 0.455, 1.55], [k * 0.05, 0.5, 1.45], 0.012)));

  // The dash behind the screen.
  add('chassis', DARK, put(pad(0.36, 0.1, 0.24, 0.035), 0, 1.03, 0.3, -0.35)); add('chassis', { c: 0x05070a, rough: 0.1 }, put(pad(0.2, 0.11, 0.02, 0.008), 0, 1.09, 0.215, 0.62));
  small('chassis', { c: 0x7fd4ff, rough: 0.2, glow: 0.25 }, put(new BoxGeometry(0.15, 0.012, 0.004), 0, 1.116, 0.187, 0.62), put(new BoxGeometry(0.05, 0.035, 0.004), 0.035, 1.085, 0.209, 0.62)); small('chassis', { c: 0xffa040, rough: 0.2, glow: 0.25 }, put(new BoxGeometry(0.04, 0.02, 0.004), -0.045, 1.085, 0.209, 0.62));
  // The edge of the screen.
  const rim = (k: number, to: number) => Array.from({ length: 15 }, (_, n) => glassAt((n / 14) * to + (1 - to) / 2, k)); add('chassis', DARK, pipe(rim(1, 1), 0.008, 28, 5), pipe(rim(0, 1), 0.009, 28, 5));

  // Seat, with a band in the colour of the racer.
  add('chassis', PAD, seat.skin(-1.3, 0.02, 0, 3, 14, true), end(seat, -1.3, 0, 3)); add('chassis', PAINT, seat.patch(-1.22, -0.1, 2.3, 2.62, 0.004, 14, 1)); small('chassis', TRIM, seat.patch(-1.22, -0.1, 2.68, 2.74, 0.004, 14, 1));
  for (const z of [-0.95, -0.7, -0.45]) small('chassis', HOLE, both((k) => pipe(Array.from({ length: 5 }, (_, n) => { const p = seat.at(z, n * 0.5, 0.001); return [p[0] * k, p[1], p[2]] as P; }), 0.005, 8, 4)));
  // The tunnel over the track.
  add('chassis', ALLOY, tunnel.skin(-1.56, 0.45, 0, 3, 6)); add('chassis', HOLE, end(tunnel, 0.42, 0, 3));
  add('chassis', PAINT, both((k) => sheet((a, b) => { const [x, y] = tunnel.at(-1.3, 2.14 + 0.72 * b); return [x + 0.004, y, -1.41 + 0.69 * a - 0.13 * b]; }, 1, 1, k)), both((k) => sheet((a, b) => { const [x, y] = tunnel.at(-1.3, 2.14 + 0.72 * b); return [x + 0.004, y, -0.68 + 0.05 * a - 0.13 * b]; }, 1, 1, k))); small('chassis', TRIM, tunnel.patch(-1.5, -0.72, 2.03, 2.1, 0.005, 4, 1));
  for (let n = 0; n < 5; n++) small('chassis', BLACK, both((k) => put(new SphereGeometry(0.011, 5, 3), k * 0.25, 0.626, -1.45 + n * 0.09)));
  // Cooler and carrier behind the seat.
  add('chassis', BLACK, put(pad(0.4, 0.028, 0.2, 0.012), 0, 0.645, -1.42)); for (let n = 0; n < 4; n++) small('chassis', BLACK, put(new BoxGeometry(0.36, 0.022, 0.012), 0, 0.665, -1.5 + n * 0.05));
  add('chassis', DARK, put(pad(0.38, 0.075, 0.07, 0.02), 0, 0.64, -1.55)); add('chassis', { c: 0xff1a10, rough: 0.12, glow: 0.5 }, put(pad(0.32, 0.034, 0.03, 0.01), 0, 0.648, -1.582), put(pad(0.17, 0.03, 0.03, 0.01), 0, 0.735, -1.298));
  add('chassis', PAINT, pipe([[-0.315, 0.5, -1.2], [-0.33, 0.55, -1.42], [-0.31, 0.65, -1.62], [-0.2, 0.71, -1.7], [0, 0.72, -1.72], [0.2, 0.71, -1.7], [0.31, 0.65, -1.62], [0.33, 0.55, -1.42], [0.315, 0.5, -1.2]], 0.017, 30, 7));
  // Running boards: open bars, so snow falls through, with a loop for the toes.
  const edge: P[] = [[0.31, 0.4, -1.4], [0.45, 0.375, -1.36], [0.6, 0.355, -1.2], [0.625, 0.35, -0.9], [0.625, 0.35, -0.2], [0.62, 0.37, 0.14], [0.585, 0.46, 0.33], [0.48, 0.58, 0.4], [0.36, 0.63, 0.38]];
  add('chassis', BLACK, both((k) => pipe(flip(edge, k), 0.017, 34, 7))); add('chassis', { ...DARK, snow: 0.6 }, both((k) => sheet((a, b) => { const z = -1.28 + 1.6 * a; return [0.31 + (0.295 - 0.12 * Math.max(0, -(z + 1.1)) * 4) * b, 0.341, z]; }, 8, 1, k)));
  for (let n = 0; n < 15; n++) small('chassis', { ...ALLOY, c: 0x6b7276, snow: 0.9 }, both((k) => put(new BoxGeometry(0.28, 0.014, 0.022), k * 0.465, 0.352, -1.14 + n * 0.095)));
  add('chassis', DARK, both((k) => sheet((a, b) => [0.33 + 0.27 * b, 0.35 + 0.2 * a * a, 0.12 + 0.24 * a], 4, 2, k)));

  // Front suspension. Each arm is given from the place where it turns.
  const ball: P = [FRONT.across, -FRONT.down, 0];
  for (const [low, high, shock, hub, k] of [['lowL', 'highL', 'shockL', 'hubL', 1], ['lowR', 'highR', 'shockR', 'hubR', -1]] as const) {
    const arm = (r: number) => [-0.15, 0.12].map((z) => rod([0, 0, z], [ball[0] * k, ball[1], z * 0.12], r, r * 0.85));
    add(low, PAINT, arm(0.02)); add(high, PAINT, arm(0.016)); small(low, BLACK, rod([ball[0] * k * 0.42, ball[1] * 0.42, -0.095], [ball[0] * k * 0.42, ball[1] * 0.42, 0.078], 0.012)); small(high, STEEL, rod([0.02 * k, -0.06, -0.09], [ball[0] * k * 0.98, ball[1] - 0.06, -0.085], 0.009));
    // The shock hangs down from its bone and is one metre long; the bone makes it as short as it has to be.
    const s = 0.56; add(shock, BLACK, rod([0, 0, 0], [0, -0.42, 0], 0.03, 0.026, 9)); add(shock, STEEL, rod([0, -0.4, 0], [0, -1, 0], 0.014)); small(shock, BLACK, put(new CylinderGeometry(0.05, 0.05, 0.03, 10), 0, -0.12, 0), put(new CylinderGeometry(0.05, 0.05, 0.03, 10), 0, -0.88, 0));
    add(shock, TRIM, pipe(Array.from({ length: 41 }, (_, n) => { const a = (n / 8) * Math.PI * 2; return [Math.cos(a) * 0.046, (-0.075 - (n / 40) * 0.42) / s, Math.sin(a) * 0.046] as P; }), 0.0095, 46, 4));
    // The leg that turns with the bars, and the ski.
    const o = -FRONT.out * k; add(hub, BLACK, rod([o * 0.9, FRONT.high - FRONT.down + 0.05, -0.02], [o * 0.7, 0.13, 0.0], 0.027, 0.031), put(pad(0.085, 0.13, 0.17, 0.02), 0, 0.09, 0), rod([o, FRONT.low - FRONT.down, -0.02], [0, 0.12, 0], 0.03, 0.036)); small(hub, STEEL, rod([-0.06, 0.105, 0.0], [0.06, 0.105, 0.0], 0.014), rod([o * 1.6, 0.17, -0.09], [o * 0.4, 0.16, 0], 0.013));
    add(hub, PAINT, ski.skin(-0.56, 0.775, 0, 3, 18)); add(hub, DARK, ski.skin(-0.56, 0.775, 3, 5, 12)); add(hub, STEEL, sheet((a, b) => { const z = -0.42 + 0.86 * a, y = sole(z)[2]!; return [(b - 0.5) * 0.022, y - 0.004 - 0.018 * Math.sin(Math.PI * Math.min(1, b * 1.0)) * Math.min(1, 8 * a, 8 * (1 - a)), z]; }, 10, 4));
    small(hub, TRIM, ski.patch(-0.3, 0.3, 0.05, 0.8, 0.003, 8, 1)); add(hub, DARK, both((m) => pipe([[m * 0.03, 0.235, 0.765], [m * 0.04, 0.33, 0.72], [m * 0.045, 0.335, 0.6], [m * 0.05, 0.2, 0.44], [m * 0.045, 0.03, 0.3]], 0.013, 14, 6)), rod([-0.04, 0.333, 0.68], [0.04, 0.333, 0.68], 0.012), put(pad(0.075, 0.045, 0.3, 0.015), 0, 0.035, 0.02));
  }

  // The bars, from the foot of their column. The grips lie across.
  const [gx, gy, gz] = BARS.grip; add('bars', BLACK, rod([0, -0.04, 0], [0, 0.17, 0], 0.032, 0.027), pipe([[-gx - 0.085, gy, gz - 0.012], [-gx + 0.08, gy, gz + 0.012], [-0.16, 0.225, 0.025], [0, 0.2, 0.03], [0.16, 0.225, 0.025], [gx - 0.08, gy, gz + 0.012], [gx + 0.085, gy, gz - 0.012]], 0.014, 32, 8));
  add('bars', PAINT, put(pad(0.2, 0.06, 0.075, 0.025), 0, 0.22, 0.022)); add('bars', RUBBER, both((k) => rod([k * (gx - 0.075), gy, gz + 0.012], [k * (gx + 0.08), gy, gz - 0.012], 0.021, 0.021, 10))); small('bars', TRIM, both((k) => rod([k * (gx + 0.08), gy, gz - 0.012], [k * (gx + 0.092), gy, gz - 0.014], 0.027, 0.027, 10)));
  small('bars', DARK, both((k) => put(pad(0.06, 0.06, 0.07, 0.018), k * (gx - 0.13), gy + 0.008, gz + 0.03)));
  // Brake lever on the left, throttle on the right, and shields that keep the wind off the paws.
  small('bars', STEEL, pipe([[gx - 0.13, gy, gz + 0.07], [gx - 0.05, gy - 0.005, gz + 0.085], [gx + 0.07, gy - 0.01, gz + 0.075]], 0.009, 8, 5), pipe([[-gx + 0.12, gy - 0.02, gz], [-gx + 0.06, gy - 0.04, gz - 0.035], [-gx + 0.03, gy - 0.05, gz - 0.05]], 0.011, 6, 5));
  add('bars', PAINT, both((k) => sheet((a, b) => { const x = gx - 0.16 + 0.29 * a, c = (b - 0.5) * 2; return [x, gy + 0.01 + c * (0.075 - 0.03 * a), gz + 0.22 - 0.05 * c * c - 0.1 * a ** 3 - 0.03 * (1 - a)]; }, 8, 6, k))); add('bars', DARK, both((k) => rod([k * (gx - 0.13), gy, gz + 0.02], [k * (gx - 0.1), gy, gz + 0.19], 0.012)));

  // Runners inside the track, with small wheels, from their middle on the ground.
  add('skid', BLACK, both((k) => sheet((a, b) => { const z = IDLER.z + 0.05 + 1.24 * a, up = 0.2 * Math.max(0, (z - 0.38) / 0.27) ** 1.6; return [0.12 + 0.02 * Math.abs(b * 2 - 1), 0.055 + up + 0.075 * b, z]; }, 12, 2, k)));
  add('skid', DARK, both((k) => [[-0.32, 0.105], [0.02, 0.105], [0.34, 0.11]].flatMap(([z, y]) => [k * 0.17, k * 0.235].map((x) => put(new CylinderGeometry(0.066, 0.066, 0.022, 14), x, y!, z!, 0, 0, Math.PI / 2)))).flat(), [-0.32, 0.02, 0.34].map((z) => rod([-0.24, 0.107, z], [0.24, 0.107, z], 0.011)));
  add('skid', ALLOY, both((k) => rod([k * 0.09, 0.13, 0.3], [k * 0.09, 0.4, -0.05], 0.018)), rod([0, 0.13, 0], [0, 0.42, -0.36], 0.02)); add('skid', TRIM, pipe(Array.from({ length: 33 }, (_, n) => { const a = (n / 8) * Math.PI * 2, t = n / 32; return [Math.cos(a) * 0.042, 0.18 + 0.2 * t, -0.07 - 0.25 * t + Math.sin(a) * 0.042] as P; }), 0.009, 30, 4));
  add('idler', DARK, both((k) => { const x = k * 0.2; return [put(new TorusGeometry(IDLER.r - 0.016, 0.016, 6, 20), x, 0, 0, 0, Math.PI / 2), ...[0, 1, 2, 3, 4].map((n) => put(put(new BoxGeometry(0.014, IDLER.r - 0.02, 0.034), 0, IDLER.r / 2, 0), x, 0, 0, (n * Math.PI * 2) / 5))]; }).flat(), rod([-0.24, 0, 0], [0.24, 0, 0], 0.016));
  // The flap that catches the snow, with the number on it for those behind.
  const fall = (a: number): [number, number] => [-0.42 * a, -0.05 * a - 0.13 * a * a]; add('flap', RUBBER, sheet((a, b) => { const [y, z] = fall(a), w = 0.27 - 0.03 * a; return [(b - 0.5) * 2 * w, y, z - 0.012 * Math.cos((b - 0.5) * 9)]; }, 8, 10, 1, (a, b) => [0.5 - (b - 0.5) * 1.75, 1 - (a - 0.14) / 0.7]));
  // A border and a plate over the lamp in the colour of the racer, as mostly the back of a scooter is seen.
  const hem = (x0: number, x1: number, a0: number, a1: number) => sheet((a, b) => { const t = a0 + (a1 - a0) * a, [y, z] = fall(t), w = 0.27 - 0.03 * t, c = x0 + (x1 - x0) * b; return [c * w, y, z - 0.012 * Math.cos(c * 4.5) - 0.004]; }, 6, 4);
  add('flap', PAINT, hem(-1, -0.86, 0, 1), hem(0.86, 1, 0, 1), hem(-0.86, 0.86, 0.88, 1)); add('chassis', PAINT, sheet((a, b) => { const p = seat.at(-1.3, 0.05 + 2.55 * a); return [p[0] * 0.8 * (b * 2 - 1), 0.735 + (p[1] - 0.735) * 0.8, -1.304]; }, 8, 2));
  return h.build();
})();

// ---- The track ----
/** The loop that the track runs along: around the rear wheel, along the snow, up to the driver under the hood and back. From the middle of the runners. */
const LOOP = (() => {
  const wheels = [[IDLER.z, IDLER.y, IDLER.r + 0.015], [0.46, 0.115, 0.085], [0.9, 0.4, 0.095]] as const, parts: { long: number; at(s: number): [number, number, number, number] }[] = [];
  const touch = wheels.map(([z, y, r], n) => { const [z2, y2, r2] = wheels[(n + 1) % 3]!, d = Math.hypot(z2 - z, y2 - y), a = Math.atan2(y2 - y, z2 - z), b = a - Math.acos((r - r2) / d); return b; });
  wheels.forEach(([z, y, r], n) => {
    const from = touch[(n + 2) % 3]!, full = Math.PI * 2, turn = (((touch[n]! - from) % full) + full) % full, to = from + turn;
    parts.push({ long: turn * r, at: (s) => { const a = from + s / r; return [z + Math.cos(a) * r, y + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; } });
    const [z2, y2, r2] = wheels[(n + 1) % 3]!, c = Math.cos(to), d = Math.sin(to), az = z + c * r, ay = y + d * r, bz = z2 + c * r2, by = y2 + d * r2, long = Math.hypot(bz - az, by - ay); parts.push({ long, at: (s) => [az + ((bz - az) * s) / long, ay + ((by - ay) * s) / long, c, d] });
  });
  const long = parts.reduce((sum, p) => sum + p.long, 0); return { long, at(s: number) { s = ((s % long) + long) % long; for (const p of parts) { if (s <= p.long) return p.at(s); s -= p.long; } return parts[0]!.at(0); } };
})();
const LUGS = 38;
/** Metres from one lug to the next. */
export const PITCH = LOOP.long / LUGS;
/** The belt with its lugs. Each corner knows where it is, where it will be half a lug further and a whole lug further, so running it needs one number. */
export const TRACK = (() => {
  const at: number[][] = [[], [], []], normal: number[][] = [[], []], tone: number[] = [], index: number[] = [];
  const corner = (s: number, x: number, h: number, n: readonly [along: number, out: number, side: number], white: number) => {
    [0, 0.5, 1].forEach((k, m) => { const [z, y, nz, ny] = LOOP.at(s + k * PITCH); at[m]!.push(x, y + ny * h, z + nz * h); if (m !== 1) normal[m >> 1]!.push(n[2], ny * n[1] + nz * n[0], nz * n[1] - ny * n[0]); }); tone.push(white); return tone.length - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => index.push(a, b, c, a, c, d);
  const strip = (x0: number, x1: number, h0: number, h1: number, n: readonly [number, number, number], white: number) => { const S = LUGS * 2; for (let k = 0; k < S; k++) { const s = (k * PITCH) / 2, e = s + PITCH / 2; quad(corner(s, x0, h0, n, white), corner(e, x0, h0, n, white), corner(e, x1, h1, n, white), corner(s, x1, h1, n, white)); } };
  const W = SKID.half - 0.005; strip(-W, W, 0, 0, [0, 1, 0], 1); strip(-W, W, -0.016, -0.016, [0, -1, 0], 0.5); strip(W, W, -0.016, 0, [0, 0, 1], 0.4); strip(-W, -W, -0.016, 0, [0, 0, -1], 0.4);
  for (let k = 0; k < LUGS; k++) for (const [x0, x1, shift, high] of [[-0.25, -0.1, 0.25, 0.04], [-0.085, 0.085, 0.6, 0.044], [0.1, 0.25, 0.25, 0.04]] as const) {
    const s = (k + shift) * PITCH, t = 0.011, u = 0.007, low = [[s - t, x0], [s + t, x0], [s + t, x1], [s - t, x1]] as const, top = [[s - u, x0 + 0.01], [s + u, x0 + 0.01], [s + u, x1 - 0.01], [s - u, x1 - 0.01]] as const, faces = [[0, [0, 0.1, -1]], [1, [1, 0.1, 0]], [2, [0, 0.1, 1]], [3, [-1, 0.1, 0]]] as const;
    for (const [f, n] of faces) { const g = (f + 1) % 4, m = [n[0], n[1], n[2]] as const; quad(corner(low[f]![0], low[f]![1], 0, m, 0.75), corner(low[g]![0], low[g]![1], 0, m, 0.75), corner(top[g]![0], top[g]![1], high, m, 0), corner(top[f]![0], top[f]![1], high, m, 0)); }
    quad(corner(top[0]![0], top[0]![1], high, [0, 1, 0], 0), corner(top[1]![0], top[1]![1], high, [0, 1, 0], 0), corner(top[2]![0], top[2]![1], high, [0, 1, 0], 0), corner(top[3]![0], top[3]![1], high, [0, 1, 0], 0));
  }
  const g = new BufferGeometry(), set = (name: string, v: number[], n: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(v), n));
  set('position', at[0]!, 3); set('midway', at[1]!, 3); set('next', at[2]!, 3); set('normal', normal[0]!, 3); set('turned', normal[1]!, 3); set('white', tone, 1); g.setIndex(index); g.computeBoundingSphere(); return g;
})();

// ---- Materials ----
/** What one scooter tells the shared materials, in the `userData` of its meshes. */
export interface Own { /** Colour of the racer. */ paint: Color; /** What stands out against it. */ trim: Color; number: number; /** The scarf and its bands. */ wool: Color; bands: Color; /** 0 to 1. */ brake: number; /** How far the track has run, as a part of the space between two lugs. */ way: number; /** How far the wind has run along the scarf, and how strong it is, 0 to 1. */ flow: number; wind: number }
const own = <K extends keyof Own>(name: K, first: Own[K]) => (uniform(first as never) as unknown as { onObjectUpdate(f: (frame: NodeFrame) => unknown): Node }).onObjectUpdate(({ object }) => (object as unknown as Object3D).userData.own?.[name]) as unknown as Own[K] extends number ? Float : Vec3;

/** All eight numbers, dark on a white disc. */
const numbers = () => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d')!;
  for (let n = 0; n < 8; n++) {
    x.save(); x.translate((n % 4) * 256 + 128, Math.floor(n / 4) * 256 + 128); x.fillStyle = '#f4f7f8'; x.beginPath(); x.arc(0, 0, 118, 0, 7); x.fill(); x.lineWidth = 9; x.strokeStyle = '#161c20'; x.beginPath(); x.arc(0, 0, 105, 0, 7); x.stroke();
    x.fillStyle = '#161c20'; x.font = 'italic 900 168px "Segoe UI", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n + 1), -6, 8); x.restore();
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
};

/** Soft patches, 0 to 1, that stay where they are on the part. The noise picture holds slopes, which run in streaks; two of them laid across each other do not. */
const snowed = () => {
  const p = positionGeometry, a = vec2(p.x.add(p.y.mul(0.8)), p.z.sub(p.y.mul(0.5))), read = (k: number, off: number) => texture(SLOPES, a.mul(k).add(off)).r.add(texture(SLOPES, vec2(a.y, a.x.negate()).mul(k * 1.13).add(off + 0.37)).r).mul(0.5);
  return read(0.6, 0.1).mul(0.6).add(read(2.3, 0.6).mul(0.4)) as Float;
};
export const LACQUER = (() => {
  const m = new MeshPhysicalNodeMaterial({ side: DoubleSide }); m.name = 'scooter';
  const look = attribute<'vec4'>('look', 'vec4') as Vec4, tint = attribute<'vec4'>('color', 'vec4') as Vec4, spot = attribute<'vec2'>('uv', 'vec2') as Vec2, p = positionGeometry, map = texture(numbers()), paint = own('paint', new Color()), trim = own('trim', new Color()), which = own('number', 0), brake = own('brake', 0);
  /** 1 between two values, with an edge as wide as a point of the picture. */
  const band = (t: Float, a: number, b: number) => { const e = max(fwidth(t), 1e-4); return smoothstep(float(a).sub(e), float(a).add(e), t).mul(smoothstep(float(b).sub(e), float(b).add(e), t).oneMinus()) as Float; };
  const kind = look.z, white = Fn(() => {
    // More on what looks up, and more on the parts near the ground.
    const up = clamp(normalWorld.y, 0, 1); return smoothstep(0.56, 0.84, snowed().mul(0.8).add(look.w.mul(up.mul(up).mul(0.5).add(0.08)))).mul(step(0.01, look.w));
  })().toVar();
  const base = Fn(() => {
    const c = tint.rgb.toVar(), x = abs(p.x), flash = p.z.add(p.y.sub(0.8).mul(0.75)) as Float;
    const striped = max(max(band(flash, 0.02, 0.1), band(flash, 0.13, 0.155)).mul(step(0.12, x)), band(x as Float, 0.05, 0.085).mul(smoothstep(0.7, 0.72, p.y)));
    // A dark wedge towards the nose, and the joints between the panels.
    const wedge = smoothstep(-0.004, 0.004, p.y.sub(0.735).add(p.z.sub(0.72).mul(-0.02)).add(x.sub(0.4).mul(0.35)).negate()).mul(step(0.62, p.z));
    const joint = max(band(p.z.add(p.y.mul(0.22)) as Float, 0.888, 0.894).mul(step(0.2, x)), band(p.z.sub(p.y.mul(0.35)) as Float, -0.262, -0.256).mul(step(0.1, x)));
    const own = mix(mix(mix(paint, trim, striped), vec3(0.012, 0.014, 0.016), wedge), vec3(0.01), joint);
    c.assign(mix(c, own, step(0.5, kind).mul(step(kind, 1.5)))); c.assign(mix(c, paint, step(1.5, kind).mul(step(kind, 2.5)))); c.assign(mix(c, trim, step(2.5, kind)));
    const at = spot.clamp(0, 1), cell = vec2(which.mod(4), which.div(4).floor()), read = map.sample(vec2(at.x.add(cell.x).div(4), float(1).sub(float(1).sub(at.y).add(cell.y).div(2)))).toVar(), inside = step(0, spot.x).mul(step(spot.x, 1)).mul(step(0, spot.y)).mul(step(spot.y, 1));
    c.assign(mix(c, read.rgb, read.a.mul(inside)));
    return mix(c, vec3(0.8, 0.86, 0.93), white);
  })();
  m.colorNode = base; m.roughnessNode = mix(look.x, 0.88, white); m.metalnessNode = look.y.mul(white.oneMinus());
  m.clearcoatNode = step(0.5, kind).mul(white.oneMinus()); m.clearcoatRoughnessNode = float(0.07);
  // Lamps.
  const g = tint.a; m.emissiveNode = tint.rgb.mul(step(0.9, g).mul(1.9).add(step(0.4, g).mul(step(g, 0.6)).mul(brake.mul(4.2).add(0.35))).add(step(0.1, g).mul(step(g, 0.3)).mul(0.9)));
  return m;
})();
export const BELT = (() => {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.85 }); m.name = 'scooter track';
  const way = own('way', 0), a = attribute<'vec3'>('position', 'vec3') as Vec3, b = attribute<'vec3'>('midway', 'vec3') as Vec3, c = attribute<'vec3'>('next', 'vec3') as Vec3, back = way.oneMinus();
  m.positionNode = a.mul(back.mul(back.sub(way))).add(b.mul(way.mul(back).mul(4))).add(c.mul(way.mul(way.sub(back)))) as Vec3;
  m.normalNode = transformNormalToView(mix(attribute<'vec3'>('normal', 'vec3') as Vec3, attribute<'vec3'>('turned', 'vec3') as Vec3, way) as Vec3);
  const white = attribute<'float'>('white', 'float') as Float; m.colorNode = mix(vec3(0.012, 0.013, 0.014), vec3(0.72, 0.78, 0.86), smoothstep(0.5, 0.85, white.mul(0.62).add(snowed().mul(0.62)))); return m;
})();
/** The scarf, in the colour of the racer with bands at its ends. `along` runs from the knot to the end of a tail, or stays 0 around the neck. */
export const WOOL = (() => {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.95 }); m.name = 'scarf';
  const paint = own('wool', new Color()), trim = own('bands', new Color()), flow = own('flow', 0), wind = own('wind', 0), at = attribute<'vec4'>('ribbon', 'vec4') as Vec4;
  /** A tail in the wind: `t` along it, `w` across, `odd` tells the two apart. In a calm it hangs down the back. */
  const tail = (t: Float, w: Float, odd: Float) => {
    const a = t.mul(5.2).sub(flow).add(odd.mul(1.9)), k = t.mul(wind.mul(0.085).add(0.012)), sway = sin(a).mul(k).add(sin(a.mul(1.73).add(1.3)).mul(k).mul(0.45)), lift = cos(a.mul(0.8).add(odd)).mul(k).mul(0.8), long = odd.mul(-0.18).add(1.0), drop = wind.oneMinus().mul(0.8).add(0.22);
    const twist = sin(a.mul(0.6).add(odd.mul(2))).mul(t).mul(0.7).add(0.35), half = w.mul(t.mul(0.03).add(0.062));
    return vec3(sway.add(odd.sub(0.5).mul(t.mul(0.2).add(0.05))).add(cos(twist).mul(half)), lift.sub(t.mul(long).mul(drop)).add(sin(twist).mul(half)), t.mul(long).mul(wind.mul(0.62).add(0.34)).negate().sub(sin(t.mul(1.57)).mul(wind.oneMinus()).mul(0.12)));
  };
  const place = tail(at.x, at.y, at.z), e = 0.01, along = tail(at.x.add(e), at.y, at.z).sub(place), out = tail(at.x, at.y.add(e), at.z).sub(place), loose = at.w;
  m.positionNode = mix(attribute<'vec3'>('position', 'vec3') as Vec3, place, loose) as Vec3; m.normalNode = transformNormalToView(mix(attribute<'vec3'>('normal', 'vec3') as Vec3, normalize(cross(along, out)), loose) as Vec3);
  // Ribs of the knitting, as long as they are wider than a point of the picture.
  const rib = at.y.mul(26), seen = smoothstep(0.4, 1.4, fwidth(rib)).oneMinus(), knit = sin(rib).mul(0.16).mul(seen).add(0.9), band = step(0.7, at.x).mul(step(at.x, 0.78)).add(step(0.84, at.x).mul(step(at.x, 0.92)));
  m.colorNode = mix(paint, trim, band).mul(knit) as Vec3; return m;
})();
export const TAILS = (() => {
  const N = 18, M = 3, at: number[] = [], index: number[] = [];
  for (const odd of [0, 1]) { const o = at.length / 4; for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { at.push(i / N, (j / M) * 2 - 1, odd, 1); if (i < N && j < M) { const a = o + i * (M + 1) + j, b = a + M + 1; index.push(a, b, a + 1, a + 1, b, b + 1); } } }
  const g = new BufferGeometry(), n = at.length / 4; g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('ribbon', new BufferAttribute(new Float32Array(at), 4)); g.setIndex(index); g.boundingSphere = new Sphere(new Vector3(0, -0.4, -0.4), 1.1); return g;
})();
export const SCREEN = (() => { const m = new MeshPhysicalNodeMaterial({ color: 0x0d1518, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.62, side: DoubleSide, depthWrite: false }); m.name = 'scooter screen'; m.forceSinglePass = true; return m; })();
