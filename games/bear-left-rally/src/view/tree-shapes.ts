/**
 * The shapes of the trees, one metre tall, made in code: spruces that hang under their snow, pines with a bare trunk, and crooked birches without leaves.
 * Each has a full shape and a light one from the same branches. Pure: no graphics card and no page, so tests can look at them. `tree-pictures.ts` makes what is on the leaves, `trees.ts` draws them.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

export const SPRUCE = 0, PINE = 0.5, BIRCH = 1;
/** Where things lie in the picture of leaves, as shares of it: left, top, wide, high. Of a bough the stem comes from the foot of its tile. */
export const TILES = {
  bough: [[0, 0, 0.25, 0.5], [0.25, 0, 0.25, 0.5]], curtain: [[0.5, 0, 0.25, 0.5]], cushion: [[0.75, 0, 0.125, 0.25]], mass: [[0.875, 0, 0.125, 0.25]], bark: [[0.75, 0.25, 0.125, 0.25]], pale: [[0.875, 0.25, 0.125, 0.25]],
  tuft: [[0, 0.5, 0.25, 0.5], [0.25, 0.5, 0.25, 0.5]], twigs: [[0.5, 0.5, 0.25, 0.5], [0.75, 0.5, 0.25, 0.5]],
} as const satisfies Record<string, readonly (readonly [number, number, number, number])[]>;
type Tile = readonly [number, number, number, number]; type V = readonly [number, number, number];

/** The same number each time for the same question, 0 to 1. */
export const chance = (n: number, salt: number) => { let h = Math.imul(n + 4001, 374761393) ^ Math.imul(salt + 1, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Collects triangles. `kind` of a point: how much light gets there, the sort of tree, 1 where its upper side carries the snow and 0 where both sides do, and how loosely it moves in the wind. */
class Leaves {
  private readonly at: number[] = []; private readonly normal: number[] = []; private readonly uv: number[] = []; private readonly kind: number[] = []; private readonly sort: number;
  constructor(sort: number) { this.sort = sort; }
  get triangles() { return this.at.length / 9; }
  /** A sheet of rows by columns; `up` turns its front to the sky. `soft`: share of the normal that is that of the whole crown, or of the clump around `from`, and not of the leaf. */
  sheet(points: readonly (readonly V[])[], tile: Tile, light: (row: number, col: number) => number, { up = true, soft = 0.65, loose = 0, from = null as V | null } = {}) {
    const R = points.length - 1, C = points[0]!.length - 1, flat = points.map((row, r) => row.map((_, c) => { const a = points[Math.min(R, r + 1)]![c]!, b = points[Math.max(0, r - 1)]![c]!, d = row[Math.min(C, c + 1)]!, e = row[Math.max(0, c - 1)]!; return unit(cross(add(a, b, -1), add(d, e, -1))); }));
    let sky = 0; for (const row of flat) for (const n of row) sky += n[1]; const turn = sky < 0 ? -1 : 1;
    const put = (r: number, c: number) => {
      const p = points[r]![c]!, n = flat[r]![c]!, l = Math.hypot(p[0], p[2]) || 1, whole: V = from ? add(unit(add(p, from, -1)), [p[0] / l * 0.4, 0.45, p[2] / l * 0.4]) : [p[0] / l * 0.85, 0.55, p[2] / l * 0.85], m = unit(add([n[0] * turn * (1 - soft), n[1] * turn * (1 - soft), n[2] * turn * (1 - soft)], whole, soft));
      this.at.push(...p); this.normal.push(...m); this.uv.push(tile[0] + tile[2] * (0.01 + 0.98 * (c / C)), tile[1] + tile[3] * (0.99 - 0.98 * (r / R))); this.kind.push(light(r / R, c / C), this.sort, up ? 1 : 0, loose * (r / R));
    };
    // Counted so that the front looks to the side of `turn`.
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) for (const [a, b] of turn > 0 ? [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const : [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]] as const) put(r + a, c + b);
  }
  /** A round stem along a line, thinner from point to point. */
  stem(line: readonly V[], thick: (part: number) => number, sides: number, tile: Tile, light: number | ((part: number) => number)) {
    // Thin ones are seen in the small pictures, where what lies beside the tile would shine through at its rim.
    const inside = thick(0) > 0.012 ? 0.9 : 0.6, N = line.length - 1, ring = (n: number) => { const w = unit(add(line[Math.min(N, n + 1)]!, line[Math.max(0, n - 1)]!, -1)), a = unit(cross(w, Math.abs(w[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0])), b = cross(w, a), r = thick(n / N); return Array.from({ length: sides + 1 }, (_, k) => { const t = (k / sides) * Math.PI * 2, out = add([a[0] * Math.cos(t), a[1] * Math.cos(t), a[2] * Math.cos(t)], b, Math.sin(t)); return { p: add(line[n]!, out, r), out }; }); };
    for (let n = 0; n < N; n++) { const p = ring(n), q = ring(n + 1); for (let k = 0; k < sides; k++) for (const [a, b] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]] as const) { const { p: at, out } = (a ? q : p)[k + b]!, part = (n + a) / N; this.at.push(...at); this.normal.push(...out); this.uv.push(tile[0] + tile[2] * (0.5 + inside * ((k + b) / sides - 0.5)), tile[1] + tile[3] * (0.5 + inside * (0.5 - part))); this.kind.push(typeof light === 'number' ? light : light(part), this.sort, 0, 0); } }
  }
  done() { const g = new BufferGeometry(), set = (name: string, data: number[], size: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(data), size)); set('position', this.at, 3); set('normal', this.normal, 3); set('uv', this.uv, 2); set('kind', this.kind, 4); return g; }
}

interface Spruce { seed: number; /** Share of its height where the lowest boughs begin. */ foot: number; /** Its widest bough, as a share of its height. */ reach: number; whorls: number; /** How deep old boughs hang. */ hang: number; /** How many places have lost their boughs. */ gaps: number; /** Where it is widest; the crown goes to a point from there. */ belly: number; bow: number }
/** Branch by branch: whorls of a few boughs a year and lighter ones between, each with its own length, height and droop; twigs hang from the older ones like curtains, and snow lies on them in cushions. */
function spruce(t: Spruce, full: boolean): BufferGeometry {
  const g = new Leaves(SPRUCE), { seed } = t, rnd = (k: number, salt: number) => chance(k + seed * 7919, salt), trunk = (y: number): V => [Math.sin(y * 3) * t.bow, y, Math.sin(y * 2.2 + 1) * t.bow * 0.7 - 0.5891 * t.bow];
  g.stem([-0.06, 0.04, 0.3, 0.62, 0.99].map(trunk), (u) => 0.021 * (1 - u) ** 0.8 + 0.0022 + (u < 0.1 ? 0.005 : 0), full ? 7 : 4, TILES.bark[0], 0.5);
  // Old twigs inside, hardly lit: an uneven cone of needles, so that nobody looks through.
  const ring = full ? 9 : 5, rows = (full ? [0, 0.12, 0.27, 0.42, 0.57, 0.72, 0.86, 1] : [0, 0.25, 0.6, 1]).map((o) => t.foot + 0.03 + (0.9 - t.foot) * o); const core = rows.map((y, r) => Array.from({ length: ring + 1 }, (_, q): V => { const a = ((q % ring) / ring) * 6.283, p = trunk(y), l = t.reach * 0.27 * (r ? Math.max(0.03, 1 - y) ** 1.35 * 1.1 : 0.25) * (0.65 + 0.7 * rnd(r * 20 + (q % ring), 60)); return [p[0] + Math.cos(a) * l, y + 0.02 * (rnd(r * 20 + (q % ring), 61) - 0.5), p[2] + Math.sin(a) * l]; }));
  for (let r = 1; r < core.length; r++) g.sheet([core[r - 1]!, core[r]!], TILES.mass[0], (v) => 0.3 + 0.5 * rows[v ? r : r - 1]!, { up: false, soft: 1 });
  const holes = Array.from({ length: t.gaps }, (_, n) => ({ y: 0.15 + 0.6 * rnd(n, 50), a: rnd(n, 51) * 6.283 })); let k = 0;
  for (let w = 0; w < t.whorls; w++) {
    const u = (w + 0.35) / t.whorls, base = t.foot + (0.975 - t.foot) * u ** 0.93, arms = Math.round(5.4 - 1.6 * u + rnd(w, 1)), first = rnd(w, 2), light = Math.round(3.4 - 1.5 * u);
    for (let j = 0; j < arms + light; j++, k++) {
      const between = j >= arms, a = between ? rnd(k, 3) * 6.283 : ((first + (j + 0.7 * (rnd(k, 3) - 0.5)) / arms) * 6.283), y = Math.min(0.97, base + ((between ? 0.5 : 0) + (rnd(k, 4) - 0.5) * 0.6) * (0.95 / t.whorls)), part = (y - t.foot) / (1 - t.foot);
      const outline = Math.min(1, 0.62 + (0.38 * part) / t.belly) * Math.max(0, 1 - part) ** 0.82 * 1.12 + 0.035, lost = holes.reduce((m, h) => Math.max(m, Math.exp(-(((y - h.y) / 0.07) ** 2)) * Math.max(0, Math.cos(a - h.a))), 0);
      const long = t.reach * outline * (between ? 0.62 : 1) * (0.68 + 0.55 * rnd(k, 5)) * (1 - 0.75 * lost); if (!full && (between ? part < 0.35 || rnd(k, 6) < 0.45 : rnd(k, 6) < 0.16)) continue; if (rnd(k, 7) < 0.05) continue;
      // Out from the trunk: young ones at the top rise, old ones hang, and the end turns up again.
      const rise = 0.85 * part ** 2.4 - 0.06 - 0.22 * t.hang * (1 - part), sag = (0.34 * (1 - part) + 0.04) * t.hang * (0.7 + 0.6 * rnd(k, 8)), c = Math.cos(a), s = Math.sin(a), bend = (rnd(k, 9) - 0.5) * 0.35, from = trunk(y), wide = long * (full ? 0.36 : 0.52) * (0.85 + 0.35 * rnd(k, 10)) + 0.004, roll = (rnd(k, 11) - 0.5) * 0.5;
      const along = (o: number): V => { const q = bend * o * o * long; return [from[0] + c * o * long - s * q, from[1] + long * (rise * o - sag * (1.9 * o * o - 1.05 * o ** 3.2)), from[2] + s * o * long + c * q]; }, across = (p: V, side: number, drop: number): V => [p[0] - s * side * wide, p[1] - Math.abs(side) * long * drop + side * roll * wide, p[2] + c * side * wide];
      const inside = (o: number) => Math.min(1, 0.3 + 0.62 * o + 0.3 * part), out = full ? [0.02, 0.36, 0.7, 1] : part > 0.35 ? [0.02, 1] : [0.02, 0.55, 1];
      g.sheet(out.map((o) => { const p = along(o); return [across(p, -1, 0.15), p, across(p, 1, 0.15)]; }), TILES.bough[k % 2]!, (r) => inside(r), { loose: 1 });
      // Twigs that hang from it.
      if (part < 0.8 && long > 0.035 && (full ? rnd(k, 12) < 0.4 : rnd(k, 12) < 0.2)) { const deep = long * (0.3 + 0.24 * rnd(k, 13)) * (0.6 + 0.5 * t.hang), top = (full ? [0.18, 0.6, 1] : [0.18, 1]).map(along); g.sheet([top.map((p): V => [p[0] - s * wide * 0.1, p[1] - deep, p[2] + c * wide * 0.1]), top], TILES.curtain[0], (r, o) => inside(o) * (0.5 + 0.4 * r), { up: false, soft: 0.8, loose: 0.6 }); }
      // And across its outer part, so that who stands before it sees twigs and not the trunk.
      if (long > 0.025 && part < 0.93 && (full || (!between && rnd(k, 19) < 0.7))) { const o = 0.5 + 0.22 * rnd(k, 20), p = along(o), deep = Math.min(0.1, long * 0.5) * (0.75 + 0.5 * rnd(k, 21)) * (0.65 + 0.35 * t.hang), top = across(p, 0, 0); g.sheet([0, 1].map((r) => [-1, 0, 1].map((q): V => { const e = across(top, q * 0.95, 0.15), back = (Math.abs(q) * 0.25 + (1 - r) * 0.12) * long; return [e[0] - c * back, e[1] - (1 - r) * deep, e[2] - s * back]; })), TILES.curtain[0], (r) => inside(o) * (0.55 + 0.35 * r), { up: false, soft: 0.8, loose: 0.6 }); }
      // A cushion of snow: round on top, and its rim hangs over the needles.
      if (full && !between && long > 0.03 && part < 0.93 && rnd(k, 14) < 0.5) { const o0 = 0.22 + 0.2 * rnd(k, 15), o1 = o0 + 0.38 + 0.22 * rnd(k, 16), half = 0.5 + 0.3 * rnd(k, 17), high = Math.min(0.024, long * 0.19) * (0.7 + 0.6 * rnd(k, 18)); g.sheet([0, 0.28, 0.72, 1].map((r, i) => { const p = along(o0 + (o1 - o0) * r), rim = i % 3 === 0; return [-1, -0.62, 0, 0.62, 1].map((q, j) => { const e = across(p, q * half, 0.15); return [e[0], e[1] + high * (rim || j % 4 === 0 ? (rim && j % 4 === 0 ? -0.1 : -0.3) : (j === 2 ? 0.84 : 0.68) + 0.24 * rnd(k * 16 + i * 5 + j, 22)), e[2]] as V; }); }), TILES.cushion[0], () => inside(0.9), { up: false, soft: 0.25 }); }
    }
  }
  // The leader at the top.
  const top = trunk(0.95); for (const a of [0.4, 1.97]) g.sheet([[0, -1], [0.55, -0.7], [1, -0.25]].map(([r]) => [-1, 0, 1].map((q): V => [top[0] + Math.cos(a) * q * 0.011 * (1.2 - r!), top[1] - 0.02 + 0.075 * r!, top[2] + Math.sin(a) * q * 0.011 * (1.2 - r!)])), TILES.bough[0], () => 1, { up: false, soft: 0.9 });
  return g.done();
}

interface Pine { seed: number; /** Share of its height where the lowest living limb begins. */ bare: number; /** Its longest limb, as a share of its height. */ reach: number; limbs: number; /** How round and flat the top of its crown is: 0 a young one that still goes to a point, 1 an old one. */ old: number; bow: number }
/** A pine: a long bare trunk that turns red higher up, and a loose crown of a few crooked limbs, each its own length. Their twigs end in sprays of long needles that stand out to all sides from one place and run into those of the next. */
function pine(t: Pine, full: boolean): BufferGeometry {
  const g = new Leaves(PINE), { seed, bare, reach, old } = t, rnd = (k: number, salt: number) => chance(k + seed * 6151, salt), mid = (a: number, b: number, o: number) => a + (b - a) * o, trunk = (y: number): V => [(Math.sin(y * 4.3 + seed) - Math.sin(seed)) * t.bow, y, Math.sin(y * 3.7) * t.bow * 1.1], end = mid(0.97, 0.9, old);
  g.stem((full ? [-0.05, 0.03, 0.2, 0.4, 0.58, 0.76, end] : [-0.05, 0.05, 0.5, end]).map(trunk), (u) => 0.0175 * (1 - u) ** 0.72 + 0.0024 + (u < 0.1 ? 0.005 : 0), full ? 8 : 4, TILES.bark[0], 0.85);
  // Short dry stubs under the crown.
  if (full) for (let n = 0; n < 4; n++) { const y = bare * (0.62 + 0.4 * rnd(n, 30)), a = rnd(n, 31) * 6.283, l = 0.02 + 0.035 * rnd(n, 32), p = trunk(y); g.stem([p, [p[0] + Math.cos(a) * l, y + l * 0.1, p[2] + Math.sin(a) * l]], (u) => 0.0028 - 0.0018 * u, 3, TILES.bark[0], 0.5); }
  let k = 0; const clump = (at: V, out: number, size: number, light: number) => {
    const n = k++, below: V = [at[0], at[1] - size * 0.35, at[2]], dim = (y: number) => light * Math.min(1, Math.max(0.35, 0.72 + (0.45 * (y - at[1])) / size)), first = rnd(n, 10) * 6.283;
    /** A spray from the middle of the clump: which way, how steep, how long, and how far it is turned around itself. */
    const spray = (a: number, steep: number, long: number, wide: number, roll: number, m: number) => {
      const ca = Math.cos(a), sa = Math.sin(a), cs = Math.cos(steep), ss = Math.sin(steep), w: V = [ca * cs, ss, sa * cs], u: V = [-ca * ss, cs, -sa * ss], side: V = [-sa * Math.cos(roll) + u[0] * Math.sin(roll), u[1] * Math.sin(roll), ca * Math.cos(roll) + u[2] * Math.sin(roll)], over = cross(side, w), foot = add(at, w, -long * 0.18);
      const cols = full ? [-1, 0, 1] : [-1, 1], points = [0, 1].map((r) => cols.map((q) => add(add(add(foot, w, long * r), side, q * wide * 0.5), over, (over[1] < 0 ? -1 : 1) * Math.abs(q) * wide * (full ? 0.13 : 0)))), flat = steep < 0.8 && Math.abs(roll) < 0.75;
      g.sheet(points, TILES.tuft[(n + m) % 2]!, (r, c) => dim(points[r]![Math.round(c * (cols.length - 1))]![1]), { up: flat, soft: 0.75, loose: 0.7, from: below });
    };
    if (full) { for (let m = 0; m < 6; m++) { const r = (salt: number) => rnd(n * 8 + m, salt); spray(first + (m + 0.5 * (r(11) - 0.5)) * 1.047, -0.1 + 0.75 * r(12), size * (0.9 + 0.35 * r(13)), size * 1.05, (r(14) - 0.5) * 1.7, m); } spray(first + 1, 1.25, size * 0.95, size * 1.1, rnd(n, 15) * 3, 1); }
    else { spray(first, 0.25, size * 1.15, size * 1.65, 0.5, 0); spray(first + 2.2, 0.2, size * 1.15, size * 1.55, -0.6, 1); spray(first + 4.2, 0.35, size * 1.15, size * 1.55, 0.3, 0); spray(out, 1.3, size * 1.05, size * 1.7, 1.57, 1); }
    // What lies on top of it.
    if (full && rnd(n, 16) < 0.5) { const half = size * (0.34 + 0.2 * rnd(n, 17)), cx = at[0] + Math.cos(out) * size * 0.2, cz = at[2] + Math.sin(out) * size * 0.2, c = Math.cos(first), s = Math.sin(first); g.sheet([-1, 0, 1].map((r) => [-1, 0, 1].map((q): V => { const f = Math.hypot(r, q); return [cx + (c * r - s * q * 0.75) * half, at[1] + size * (0.5 - 0.17 * f * f), cz + (s * r + c * q * 0.75) * half]; })), TILES.cushion[0], () => light, { up: false, soft: 0.2 }); }
  };
  for (let n = 0; n < t.limbs; n++) {
    const part = n / (t.limbs - 1), y = Math.min(end - 0.01, bare + (end - bare) * (part ** 0.9 + (rnd(n, 1) - 0.5) * 0.09 * (1 - part))), a = n * 2.4 + rnd(n, 2) * 1.3, c = Math.cos(a), s = Math.sin(a), from = trunk(y);
    const outline = mid(1.02 - 0.86 * part, 0.62 + 0.55 * Math.sin(Math.min(1, part * 1.2 + 0.1) * 2.5) - 0.28 * part, old), long = reach * outline * (0.62 + 0.55 * rnd(n, 3)), rise = Math.min(mid(0.25 + 0.3 * part, 0.02 + 0.8 * part, old) + 0.4 * (rnd(n, 4) - 0.5), (1.0 - y) / long - 0.1), turn = (rnd(n, 5) - 0.5) * 1.1;
    const along = (o: number): V => { const q = turn * Math.sin(o * 2.4) * long * 0.45; return [from[0] + c * o * long - s * q, from[1] + long * (rise * o + 0.2 * o * o - 0.075 * Math.sin(o * 4.4)), from[2] + s * o * long + c * q]; };
    g.stem((full ? [0, 0.3, 0.62, 1] : [0, 1]).map(along), (u) => (0.0042 + 0.012 * long) * (1 - u) + 0.001, full ? 4 : 3, TILES.bark[0], 0.6);
    const light = (o: number) => Math.min(1, 0.5 + 0.32 * o + 0.3 * part), size = reach * mid(0.33, 0.32, old); clump(along(1), a, size * (0.8 + 0.4 * rnd(n, 6)), light(1));
    // Side limbs, left and right in turn.
    const sides = long > reach * 0.5 ? 4 : 2; for (let m = 0; m < sides; m++) {
      const r = (salt: number) => rnd(n * 6 + m, salt), o = 0.3 + (0.62 * (m + 0.3 + 0.5 * r(20))) / sides, b = a + (m % 2 ? 1 : -1) * (0.6 + 0.55 * r(21)), l = long * (0.3 + 0.2 * r(22)) * (1.15 - 0.5 * o), p = along(o), q: V = [p[0] + Math.cos(b) * l, p[1] + l * (0.18 + 0.5 * r(23)), p[2] + Math.sin(b) * l]; if (full) g.stem([p, q], (u) => 0.0028 - 0.0018 * u, 3, TILES.bark[0], 0.55); clump(q, b, size * (0.72 + 0.45 * r(24)), light(o));
    }
  }
  return g.done();
}

/** A mountain birch in winter: crooked stems from one foot, arms that reach up, and a haze of thin twigs. */
function birch(seed: number, stems: number, full: boolean): BufferGeometry {
  const g = new Leaves(BIRCH), rnd = (k: number, salt: number) => chance(k + seed * 4919, salt); let k = 0;
  for (let n = 0; n < stems; n++) {
    const a = rnd(n, 1) * 6.283 + n * 2.3, tall = n ? 0.62 + 0.3 * rnd(n, 2) : 0.94, lean = (stems > 1 ? 0.16 : 0.04) + 0.14 * rnd(n, 3), wave = 0.035 + 0.04 * rnd(n, 4), turn = rnd(n, 5) * 6, c = Math.cos(a), s = Math.sin(a), thick = (n ? 0.015 : 0.02) * (stems > 1 ? 0.9 : 1.1);
    const trunk = (o: number): V => { const out = lean * Math.sin(o * 1.5) + 0.008 * Math.min(1, n), q = wave * Math.sin(o * 5.5 + turn) * Math.min(1, o * 3); return [c * out - s * q, o * tall, s * out + c * q + wave * 0.6 * Math.sin(o * 8 + turn) * o]; };
    g.stem((full ? [-0.07, 0.03, 0.14, 0.27, 0.4, 0.53, 0.66, 0.8, 1] : [-0.07, 0.25, 0.6, 1]).map(trunk), (u) => thick * (1 - u) ** 0.8 + 0.0016 + (u < 0.05 ? 0.005 : 0), full ? 7 : 3, TILES.pale[0], 1);
    const arms = stems > 1 ? 9 : 14; for (let j = 0; j < arms; j++) {
      const part = (j + 0.4) / arms, o = 0.24 + 0.74 * part, b = j * 2.4 + rnd(j + n * 50, 6) * 1.3, long = (0.3 * (1 - part * 0.62)) * (0.65 + 0.6 * rnd(j + n * 50, 7)) * (n ? 0.75 : 1), up = 0.55 + 0.9 * part + 0.4 * (rnd(j + n * 50, 8) - 0.5), cb = Math.cos(b), sb = Math.sin(b), from = trunk(o), crook = (rnd(j + n * 50, 9) - 0.5) * 0.5;
      const along = (r: number): V => { const q = crook * Math.sin(r * 4) * long * 0.45; return [from[0] + cb * r * long * 0.85 - sb * q, from[1] + long * (up * r - 0.25 * r * r + 0.06 * Math.sin(r * 7)), from[2] + sb * r * long * 0.85 + cb * q]; };
      g.stem((full ? [0, 0.35, 0.7, 1] : [0, 1]).map(along), (u) => thick * 0.34 * (1 - u) + 0.0011, 3, TILES.pale[0], 0.75);
      const fans = full ? 5 : 2; for (let m = 0; m < fans; m++, k++) {
        const r = 0.28 + (0.72 * (m + 0.3)) / fans, p = along(r), size = (full ? 0.15 : 0.22) * (0.7 + 0.6 * rnd(k, 10)) * (1 - 0.3 * part), e = b + (rnd(k, 11) - 0.5) * 2.4, lift = 0.35 + 0.9 * rnd(k, 12), ce = Math.cos(e), se = Math.sin(e), f = rnd(k, 13) * 3.14, cf = Math.cos(f), sf = Math.sin(f);
        // A fan along its own way out, turned around that way, with the ends hanging a little.
        g.sheet((full ? [0, 0.5, 1] : [0, 1]).map((v) => [-1, 1].map((q): V => { const w = q * size * 0.48; return [p[0] + ce * v * size - se * w * cf, p[1] + size * (lift * v - 0.42 * v * v) + w * sf, p[2] + se * v * size + ce * w * cf]; })), TILES.twigs[k % 2]!, () => 1, { up: false, soft: 0.85, loose: 1 });
      }
    }
  }
  return g.done();
}

export interface Shape { readonly sort: 'spruce' | 'pine' | 'birch'; /** Full and light. */ make(full: boolean): BufferGeometry }
/** All shapes; their number is that of their place in the picture of whole trees as well. */
export const SHAPES: readonly Shape[] = [
  ...([
    { seed: 1, foot: 0.03, reach: 0.225, whorls: 21, hang: 1, gaps: 2, belly: 0.14, bow: 0.006 }, { seed: 2, foot: 0.05, reach: 0.165, whorls: 23, hang: 1.35, gaps: 4, belly: 0.3, bow: 0.012 },
    { seed: 3, foot: 0.02, reach: 0.27, whorls: 17, hang: 0.7, gaps: 1, belly: 0.1, bow: 0.004 }, { seed: 4, foot: 0.045, reach: 0.2, whorls: 20, hang: 1.2, gaps: 6, belly: 0.36, bow: 0.018 },
  ] as const).map((t): Shape => ({ sort: 'spruce', make: (full) => spruce(t, full) })),
  ...([
    { seed: 11, bare: 0.48, reach: 0.22, limbs: 13, old: 1, bow: 0.014 }, { seed: 12, bare: 0.6, reach: 0.17, limbs: 11, old: 0.75, bow: 0.02 }, { seed: 13, bare: 0.3, reach: 0.25, limbs: 14, old: 0, bow: 0.006 },
  ] as const).map((t): Shape => ({ sort: 'pine', make: (full) => pine(t, full) })),
  ...([[21, 1], [22, 3], [23, 2]] as const).map(([seed, stems]): Shape => ({ sort: 'birch', make: (full) => birch(seed, stems, full) })),
];
/** How many shapes each sort has, and the number of its first. */
export const OF = { spruce: { first: 0, many: 4 }, pine: { first: 4, many: 3 }, birch: { first: 7, many: 3 } } as const;
/** Farthest from the trunk that a shape reaches. */
export const reachOf = (g: BufferGeometry) => { const p = g.attributes.position!, v = new Vector3(); let far = 0; for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); far = Math.max(far, Math.hypot(v.x, v.z)); } return far; };
