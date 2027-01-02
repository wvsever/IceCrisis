/**
 * The shapes of the trees, one metre tall, made in code: spruces that hang under their snow, pines with a bare trunk, and crooked birches without leaves.
 * Each has a full shape and a light one from the same branches. Pure: no graphics card and no page, so tests can look at them. `tree-pictures.ts` makes what is on the leaves, `trees.ts` draws them.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

export const SPRUCE = 0, PINE = 0.5, BIRCH = 1;
/** Where things lie in the picture of leaves, as shares of it: left, top, wide, high. Of a bough the stem comes from the foot of its tile. */
export const TILES = {
  bough: [[0, 0, 0.25, 0.5], [0.25, 0, 0.25, 0.5]], sprig: [[0.5, 0, 0.125, 0.5], [0.625, 0, 0.125, 0.5]], cushion: [[0.75, 0, 0.125, 0.25]], mass: [[0.875, 0, 0.125, 0.25]], bark: [[0.75, 0.25, 0.125, 0.25]], pale: [[0.875, 0.25, 0.125, 0.25]],
  tuft: [[0, 0.5, 0.25, 0.5], [0.25, 0.5, 0.25, 0.5]], twigs: [[0.5, 0.5, 0.25, 0.5], [0.75, 0.5, 0.25, 0.5]],
} as const satisfies Record<string, readonly (readonly [number, number, number, number])[]>;
type Tile = readonly [number, number, number, number]; type V = readonly [number, number, number];

/** The same number each time for the same question, 0 to 1. */
export const chance = (n: number, salt: number) => { let h = Math.imul(n + 4001, 374761393) ^ Math.imul(salt + 1, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Collects triangles. `kind` of a point: how much light gets there, the sort of tree, 1 where its upper side carries the snow and 0 where both sides do, and how loosely it moves in the wind, which for birches and pines also says what is finer than a point can show: from 0.55 on. */
class Leaves {
  private readonly at: number[] = []; private readonly normal: number[] = []; private readonly uv: number[] = []; private readonly kind: number[] = []; private readonly sort: number;
  constructor(sort: number) { this.sort = sort; }
  get triangles() { return this.at.length / 9; }
  /** A sheet of rows by columns; `up` turns its front to the sky. `soft`: share of the normal that is that of the whole crown, or of the clump around `from`, and not of the leaf. */
  sheet(points: readonly (readonly V[])[], tile: Tile, light: (row: number, col: number) => number, { up = true, soft = 0.65, loose = 0, hold = 0, from = null as V | null } = {}) {
    const R = points.length - 1, C = points[0]!.length - 1, flat = points.map((row, r) => row.map((_, c) => { const a = points[Math.min(R, r + 1)]![c]!, b = points[Math.max(0, r - 1)]![c]!, d = row[Math.min(C, c + 1)]!, e = row[Math.max(0, c - 1)]!; return unit(cross(add(a, b, -1), add(d, e, -1))); }));
    let sky = 0; for (const row of flat) for (const n of row) sky += n[1]; const turn = sky < 0 ? -1 : 1;
    const put = (r: number, c: number) => {
      const p = points[r]![c]!, n = flat[r]![c]!, l = Math.hypot(p[0], p[2]) || 1, whole: V = from ? add(unit(add(p, from, -1)), [p[0] / l * 0.4, 0.45, p[2] / l * 0.4]) : [p[0] / l * 0.85, 0.55, p[2] / l * 0.85], m = unit(add([n[0] * turn * (1 - soft), n[1] * turn * (1 - soft), n[2] * turn * (1 - soft)], whole, soft));
      this.at.push(...p); this.normal.push(...m); this.uv.push(tile[0] + tile[2] * (0.01 + 0.98 * (c / C)), tile[1] + tile[3] * (0.99 - 0.98 * (r / R))); this.kind.push(light(r / R, c / C), this.sort, up ? 1 : 0, hold + (loose - hold) * (r / R));
    };
    // Counted so that the front looks to the side of `turn`.
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) for (const [a, b] of turn > 0 ? [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const : [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]] as const) put(r + a, c + b);
  }
  /** A flat twig with its needles, from its foot one way, turned around itself by `roll`. */
  sprig(foot: V, way: V, long: number, wide: number, roll: number, tile: Tile, light: (row: number) => number, bend = 0) {
    const u = unit(cross(way, Math.abs(way[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), v = cross(u, way), side: V = [u[0] * Math.cos(roll) + v[0] * Math.sin(roll), u[1] * Math.cos(roll) + v[1] * Math.sin(roll), u[2] * Math.cos(roll) + v[2] * Math.sin(roll)];
    this.sheet((bend ? [0, 0.5, 1] : [0, 1]).map((r) => { const p = add(foot, way, long * r), q: V = [p[0], p[1] - bend * long * r * r, p[2]]; return [add(q, side, -wide / 2), add(q, side, wide / 2)]; }), tile, light, { up: false, soft: 0.8, loose: 0.8 });
  }
  /** A round stem along a line, thinner from point to point. Each piece shows the whole picture of the bark, every other one upside down, so that it stays sharp close by. `brown`: for a birch, how far it is the colour of a twig, 0 to 0.55. */
  stem(line: readonly V[], thick: (part: number) => number, sides: number, tile: Tile, light: number | ((part: number) => number), brown: (part: number) => number = () => 0) {
    // Thin ones are seen in the small pictures, where what lies beside the tile would shine through at its rim.
    const inside = thick(0) > 0.012 ? 0.9 : 0.6, N = line.length - 1, ring = (n: number) => { const w = unit(add(line[Math.min(N, n + 1)]!, line[Math.max(0, n - 1)]!, -1)), a = unit(cross(w, Math.abs(w[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0])), b = cross(w, a), r = thick(n / N); return Array.from({ length: sides + 1 }, (_, k) => { const t = (k / sides) * Math.PI * 2, out = add([a[0] * Math.cos(t), a[1] * Math.cos(t), a[2] * Math.cos(t)], b, Math.sin(t)); return { p: add(line[n]!, out, r), out }; }); };
    for (let n = 0; n < N; n++) { const p = ring(n), q = ring(n + 1); for (let k = 0; k < sides; k++) for (const [a, b] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]] as const) { const { p: at, out } = (a ? q : p)[k + b]!, part = (n + a) / N; this.at.push(...at); this.normal.push(...out); this.uv.push(tile[0] + tile[2] * (0.5 + inside * ((k + b) / sides - 0.5)), tile[1] + tile[3] * (0.5 + inside * ((n + a) % 2 ? -0.5 : 0.5))); this.kind.push(typeof light === 'number' ? light : light(part), this.sort, 0, brown(part)); } }
  }
  done() { const g = new BufferGeometry(), set = (name: string, data: number[], size: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(data), size)); set('position', this.at, 3); set('normal', this.normal, 3); set('uv', this.uv, 2); set('kind', this.kind, 4); return g; }
}

interface Spruce { seed: number; /** Share of its height where the lowest boughs begin. */ foot: number; /** Its widest bough, as a share of its height. */ reach: number; whorls: number; /** How deep old boughs hang. */ hang: number; /** How many places have lost their boughs. */ gaps: number; /** Where it is widest; the crown goes to a point from there. */ belly: number; bow: number }
/** Branch by branch: whorls of a few boughs a year and lighter ones between, each with its own length, height and droop; twigs hang from the older ones like curtains, and snow lies on them in cushions. */
function spruce(t: Spruce, full: boolean): BufferGeometry {
  const g = new Leaves(SPRUCE), { seed } = t, rnd = (k: number, salt: number) => chance(k + seed * 7919, salt), trunk = (y: number): V => [Math.sin(y * 3) * t.bow, y, Math.sin(y * 2.2 + 1) * t.bow * 0.7 - 0.5891 * t.bow];
  g.stem([-0.06, 0.04, 0.3, 0.62, 0.99].map(trunk), (u) => 0.021 * (1 - u) ** 0.8 + 0.0022 + (u < 0.1 ? 0.005 : 0), full ? 7 : 4, TILES.bark[0], 0.5);
  const holes = Array.from({ length: t.gaps }, (_, n) => ({ y: 0.15 + 0.6 * rnd(n, 50), a: rnd(n, 51) * 6.283 })); let k = 0;
  for (let w = 0; w < t.whorls; w++) {
    const u = (w + 0.35) / t.whorls, base = t.foot + (0.975 - t.foot) * u ** 0.93, arms = Math.round(5.4 - 1.6 * u + rnd(w, 1)), first = rnd(w, 2), light = Math.round(3.4 - 1.5 * u);
    for (let j = 0; j < arms + light; j++, k++) {
      const between = j >= arms, a = between ? rnd(k, 3) * 6.283 : ((first + (j + 0.7 * (rnd(k, 3) - 0.5)) / arms) * 6.283), y = Math.min(0.97, base + ((between ? 0.5 : 0) + (rnd(k, 4) - 0.5) * 0.6) * (0.95 / t.whorls)), part = (y - t.foot) / (1 - t.foot);
      const outline = Math.min(1, 0.62 + (0.38 * part) / t.belly) * Math.max(0, 1 - part) ** 0.82 * 1.12 + 0.035, lost = holes.reduce((m, h) => Math.max(m, Math.exp(-(((y - h.y) / 0.07) ** 2)) * Math.max(0, Math.cos(a - h.a))), 0);
      const long = t.reach * outline * (between ? 0.62 : 1) * (0.68 + 0.55 * rnd(k, 5)) * (1 - 0.75 * lost); if (!full && (between ? part < 0.35 || rnd(k, 6) < 0.45 : rnd(k, 6) < 0.16)) continue; if (rnd(k, 7) < 0.05) continue;
      // Out from the trunk: young ones at the top rise, old ones hang, and the end turns up again.
      const rise = 0.85 * part ** 2.4 - 0.06 - 0.22 * t.hang * (1 - part), sag = (0.34 * (1 - part) + 0.04) * t.hang * (0.7 + 0.6 * rnd(k, 8)), c = Math.cos(a), s = Math.sin(a), bend = (rnd(k, 9) - 0.5) * 0.35, from = trunk(y), wide = long * (full ? 0.38 : 0.52) * (0.85 + 0.35 * rnd(k, 10)) + 0.004, roll = (rnd(k, 11) - 0.5) * 0.5;
      const along = (o: number): V => { const q = bend * o * o * long; return [from[0] + c * o * long - s * q, from[1] + long * (rise * o - sag * (1.9 * o * o - 1.05 * o ** 3.2)), from[2] + s * o * long + c * q]; }, across = (p: V, side: number, drop: number): V => [p[0] - s * side * wide, p[1] - Math.abs(side) * long * drop + side * roll * wide, p[2] + c * side * wide];
      const inside = (o: number) => Math.min(1, 0.42 + 0.5 * o + 0.3 * part), out = full ? (part > 0.72 ? [0.02, 0.5, 1] : [0.02, 0.36, 0.7, 1]) : part > 0.35 ? [0.02, 1] : [0.02, 0.55, 1];
      g.sheet(out.map((o) => { const p = along(o); return [across(p, -1, 0.15), p, across(p, 1, 0.15)]; }), TILES.bough[k % 2]!, (r) => inside(r), { loose: 1 });
      // Old needles and dead twigs near the trunk, hanging across the bough: ragged, and no darker than the bough is there, so that one looks neither through the tree nor at something dark in it.
      if (long > 0.02 && rnd(k, 19) < 0.8) { const p = along(0.16 + 0.42 * rnd(k, 20)), turn = (rnd(k, 21) - 0.5) * 0.9, ct = Math.cos(a + turn), st = Math.sin(a + turn), half = Math.min(0.036, long * 0.34) * (full ? 1 : 1.25), deep = (1.35 / t.whorls) * (0.8 + 0.6 * rnd(k, 22)); g.sheet([0, 1].map((r) => [-1, 1].map((q): V => [p[0] - st * q * half + c * (1 - r) * 0.008, p[1] + deep * (r - 0.8), p[2] + ct * q * half + s * (1 - r) * 0.008])), TILES.mass[0], (r) => 0.55 + 0.15 * r + 0.3 * part, { up: false, soft: 0.95, loose: 0.3 }); }
      // Twigs that leave it to both sides and hang, each its own way, so that it has depth and nowhere a straight rim: of young boughs they point out, of old ones down.
      const twigs = full ? Math.round((between ? 2 : 4) * (long > 0.035 ? 1 : 0.5) + 2.4 * (1 - part) + rnd(k, 12)) : between ? 1 : 2, down = (0.45 + 0.75 * (1 - part)) * (0.55 + 0.45 * t.hang), hand = rnd(k, 13) < 0.5 ? 1 : -1;
      if (long > 0.02) for (let m = 0; m < twigs; m++) {
        const r = (salt: number) => rnd(k * 9 + m, salt), side = m % 2 ? hand : -hand, o = 0.16 + (0.76 * (m + 0.2 + 0.7 * r(30))) / twigs, q = side * (0.05 + 0.5 * r(31)), ahead = 0.3 + 0.5 * r(32), beside = side * (0.3 + 0.55 * r(33)), way = unit([c * ahead - s * beside, rise * 0.5 - down * (0.5 + 1.1 * r(34)), s * ahead + c * beside]), l = Math.min(0.085, long * (full ? 0.5 : 0.62)) * (0.7 + 0.55 * r(35)) * (1.15 - 0.45 * o);
        g.sprig(across(along(o), q, 0.15), way, l, l * (full ? 0.6 : 0.85), (r(36) - 0.5) * 2, TILES.sprig[(k + m) % 2]!, (v) => inside(o) * (0.72 + 0.28 * v));
      }
      // Cushions of snow where it is not too steep: long and narrow, round on top, and their rims hang over the needles.
      if (full && !between && long > 0.03 && part < 0.93) for (let m = 0; m < 2; m++) { const r = (salt: number) => rnd(k * 2 + m, salt); if (r(14) > 0.2) continue; const o0 = 0.28 + 0.36 * m + 0.14 * r(15), o1 = o0 + 0.24 + 0.16 * r(16), half = (0.18 + 0.2 * r(17)) * (1 - 0.2 * m), high = Math.min(0.015, long * 0.15) * (0.7 + 0.6 * r(18)), q0 = (r(23) - 0.5) * 0.5; g.sheet([0, 0.3, 0.7, 1].map((v, i) => { const p = along(o0 + (o1 - o0) * v), rim = i % 3 === 0; return [-1, -0.62, 0, 0.62, 1].map((q, j) => { const e = across(p, q0 + q * half, 0.15), edge = j % 4 === 0; return [e[0], e[1] + high * (rim || edge ? (rim && edge ? -0.5 : -0.2) : (j === 2 ? 0.95 : 0.55) + 0.3 * r(24 + j + i * 5)), e[2]] as V; }); }), TILES.cushion[0], () => inside(0.9), { up: false, soft: 0.6 }); }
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
    const spray = (a: number, steep: number, long: number, wide: number, roll: number, m: number, back = 0) => {
      const ca = Math.cos(a), sa = Math.sin(a), cs = Math.cos(steep), ss = Math.sin(steep), w: V = [ca * cs, ss, sa * cs], u: V = [-ca * ss, cs, -sa * ss], side: V = [-sa * Math.cos(roll) + u[0] * Math.sin(roll), u[1] * Math.sin(roll), ca * Math.cos(roll) + u[2] * Math.sin(roll)], over = cross(side, w), foot = add([at[0] - Math.cos(out) * back, at[1] - 0.35 * back, at[2] - Math.sin(out) * back], w, -long * 0.18);
      const cols = full ? [-1, 0, 1] : [-1, 1], points = [0, 1].map((r) => cols.map((q) => add(add(add(foot, w, long * r), side, q * wide * 0.5), over, (over[1] < 0 ? -1 : 1) * Math.abs(q) * wide * (full ? 0.13 : 0)))), flat = steep < 0.8 && Math.abs(roll) < 0.75;
      g.sheet(points, TILES.tuft[(n + m) % 2]!, (r, c) => dim(points[r]![Math.round(c * (cols.length - 1))]![1]), { up: flat, soft: 0.75, loose: 0.8, hold: 0.55, from: below });
    };
    if (full) { for (let m = 0; m < 6; m++) { const r = (salt: number) => rnd(n * 8 + m, salt); spray(out + (m % 2 ? 1 : -1) * (0.15 + 0.32 * m) + 0.5 * (r(11) - 0.5), -0.05 + 0.75 * r(12), size * (0.75 + 0.6 * r(13)), size * 1.05, (r(14) - 0.5) * 1.7, m, size * (0.16 * m - 0.25)); } spray(first + 1, 1.25, size * 0.95, size * 1.1, rnd(n, 15) * 3, 1); }
    else { spray(first, 0.25, size * 1.2, size * 1.6, 0.5, 0); spray(first + 2.2, 0.2, size * 1.2, size * 1.5, -0.6, 1); spray(first + 4.2, 0.35, size * 1.2, size * 1.5, 0.3, 0); spray(out, 1.2, size * 1.1, size * 1.5, 1.57, 1); }
    // What lies on top of it.
    if (full && rnd(n, 16) < 0.5) { const half = size * (0.34 + 0.2 * rnd(n, 17)), cx = at[0] + Math.cos(out) * size * 0.2, cz = at[2] + Math.sin(out) * size * 0.2, c = Math.cos(first), s = Math.sin(first); g.sheet([-1, 0, 1].map((r) => [-1, 0, 1].map((q): V => { const f = Math.hypot(r, q); return [cx + (c * r - s * q * 0.75) * half, at[1] + size * (0.5 - 0.17 * f * f), cz + (s * r + c * q * 0.75) * half]; })), TILES.cushion[0], () => light, { up: false, soft: 0.2 }); }
  };
  for (let n = 0; n < t.limbs; n++) {
    const part = n / (t.limbs - 1), y = Math.min(end - 0.01, bare + (end - bare) * (part ** 0.9 + (rnd(n, 1) - 0.5) * 0.09 * (1 - part))), a = n * 2.4 + rnd(n, 2) * 1.3, c = Math.cos(a), s = Math.sin(a), from = trunk(y);
    const outline = mid(1.02 - 0.86 * part, 0.62 + 0.55 * Math.sin(Math.min(1, part * 1.2 + 0.1) * 2.5) - 0.28 * part, old), long = reach * outline * (0.62 + 0.55 * rnd(n, 3)), rise = Math.min(mid(0.25 + 0.3 * part, 0.02 + 0.8 * part, old) + 0.4 * (rnd(n, 4) - 0.5), (1.0 - y) / long - 0.1), turn = (rnd(n, 5) - 0.5) * 1.1;
    const along = (o: number): V => { const q = turn * Math.sin(o * 2.4) * long * 0.45; return [from[0] + c * o * long - s * q, from[1] + long * (rise * o + 0.2 * o * o - 0.075 * Math.sin(o * 4.4)), from[2] + s * o * long + c * q]; };
    g.stem((full ? [0, 0.3, 0.62, 1] : [0, 1]).map(along), (u) => (0.0042 + 0.012 * long) * (1 - u) + 0.001, full ? 4 : 3, TILES.bark[0], 0.6);
    const light = (o: number) => Math.min(1, 0.5 + 0.32 * o + 0.3 * part), size = reach * mid(0.27, 0.27, old); clump(along(1), a, size * (0.8 + 0.4 * rnd(n, 6)), light(1));
    // Side limbs, left and right in turn.
    const sides = long > reach * 0.72 ? 6 : long > reach * 0.45 ? 5 : 3; for (let m = 0; m < sides; m++) {
      const r = (salt: number) => rnd(n * 6 + m, salt), o = 0.3 + (0.62 * (m + 0.3 + 0.5 * r(20))) / sides, b = a + (m % 2 ? 1 : -1) * (0.6 + 0.55 * r(21)), l = long * (0.3 + 0.2 * r(22)) * (1.15 - 0.5 * o), p = along(o), q: V = [p[0] + Math.cos(b) * l, p[1] + l * (0.18 + 0.5 * r(23)), p[2] + Math.sin(b) * l]; if (full) g.stem([p, q], (u) => 0.0028 - 0.0018 * u, 3, TILES.bark[0], 0.55); clump(q, b, size * (0.72 + 0.45 * r(24)), light(o));
    }
  }
  return g.done();
}

/** A mountain birch in winter: crooked pale stems from one foot, limbs that reach up at a narrow angle and turn brown as they get thin, limbs of those, and long fine twigs that fork again and again. */
function birch(seed: number, stems: number, full: boolean): BufferGeometry {
  const g = new Leaves(BIRCH), rnd = (k: number, salt: number) => chance(k + seed * 4919, salt); let k = 0;
  /** Long twigs that leave a limb near one place, each its own way around it. */
  const fan = (p: V, a: number, rise: number, size: number, lights: number) => { const n = k++, e = a + (rnd(n, 11) - 0.5) * 1.5, up = rise + 0.7 * (rnd(n, 12) - 0.5), ce = Math.cos(e), se = Math.sin(e), f = rnd(n, 13) * 3.14, cf = Math.cos(f), sf = Math.sin(f), cu = Math.cos(up), su = Math.sin(up), wide = size * 0.4, long = size * (0.85 + 0.5 * rnd(n, 10));
    // Their ends hang a little.
    g.sheet((full ? [0, 0.5, 1] : [0, 1]).map((v) => [-1, 1].map((q): V => [p[0] + ce * cu * v * long + q * wide * (-se * cf - ce * su * sf), p[1] + long * (su * v - 0.16 * v * v) + q * wide * cu * sf, p[2] + se * cu * v * long + q * wide * (ce * cf - se * su * sf)])), TILES.twigs[n % 2]!, () => lights, { up: false, soft: 0.85, loose: 1, hold: 0.55 }); };
  for (let n = 0; n < stems; n++) {
    const a = rnd(n, 1) * 6.283 + n * 2.3, tall = n ? 0.66 + 0.28 * rnd(n, 2) : 0.9, lean = (stems > 1 ? 0.13 : 0.03) + 0.1 * rnd(n, 3), wave = 0.02 + 0.025 * rnd(n, 4), turn = rnd(n, 5) * 6, c = Math.cos(a), s = Math.sin(a), thick = (n ? 0.0125 : 0.016) * (stems > 1 ? 0.9 : 1.1);
    const trunk = (o: number): V => { const out = lean * Math.sin(o * 1.5) + 0.008 * Math.min(1, n), q = wave * Math.sin(o * 5.5 + turn) * Math.min(1, o * 3); return [c * out - s * q, o * tall, s * out + c * q + wave * 0.6 * Math.sin(o * 8 + turn) * o]; };
    g.stem((full ? [-0.07, 0.03, 0.14, 0.27, 0.4, 0.53, 0.66, 0.8, 1] : [-0.07, 0.25, 0.6, 1]).map(trunk), (u) => thick * (1 - u) ** 0.85 + 0.0012 + (u < 0.05 ? 0.005 : 0), full ? 7 : 3, TILES.pale[0], (u) => (u < 0.1 ? 0.45 + 5 * u : Math.min(1, 1.6 - 1.25 * u)), (u) => 0.55 * Math.max(0, (u - 0.5) * 2));
    for (let m = 0; m < 3; m++) fan(trunk(0.8 + 0.09 * m), m * 2.1 + seed, 1.15, 0.17 * tall, 1);
    const arms = stems > 1 ? 11 : 17; for (let j = 0; j < arms; j++) {
      const r = (salt: number) => rnd(j + n * 50, salt), part = (j + 0.4) / arms, o = 0.2 + 0.74 * part, b = j * 2.4 + r(6) * 1.3, long = 0.34 * (1 - part * 0.6) * (0.65 + 0.6 * r(7)) * (n ? 0.8 : 1) * (part < 0.12 ? 0.7 : 1), up = 0.8 + 0.75 * part + 0.5 * (r(8) - 0.5), cb = Math.cos(b), sb = Math.sin(b), from = trunk(o), crook = (r(9) - 0.5) * 0.45, lights = 0.85;
      // First out, then up.
      const along = (q: number): V => { const w = crook * Math.sin(q * 4) * long * 0.4; return [from[0] + cb * long * 0.62 * q ** 0.85 - sb * w, from[1] + long * (up * (0.55 * q + 0.45 * q * q) + 0.03 * Math.sin(q * 7)), from[2] + sb * long * 0.62 * q ** 0.85 + cb * w]; };
      g.stem((full ? [0, 0.3, 0.65, 1] : [0, 1]).map(along), (u) => thick * 0.36 * (1 - 0.6 * part) * (1 - u) ** 1.2 + 0.0007, 3, TILES.pale[0], (u) => 0.85 - 0.5 * u, (u) => (full ? 0.04 + 0.51 * u : 0.45 + 0.1 * u));
      const size = 0.16 * (1 - 0.25 * part); fan(along(0.78), b, 0.95, size * 1.3, lights); if (full) fan(along(0.5), b + 1, 0.9, size * 1.2, lights); if (!full) { fan(along(0.35), b + 0.9, 0.8, size * 1.35, lights); fan(along(0.6), b - 0.9, 0.9, size * 1.35, lights); if (long > 0.17) fan(along(0.75), b + 0.3, 0.9, size * 1.3, lights); continue; }
      // Limbs of this one, left and right in turn, with their own twigs.
      const sides = long > 0.2 ? 4 : 3; for (let m = 0; m < sides; m++) {
        const v = (salt: number) => rnd(j * 8 + n * 400 + m, salt), q = 0.22 + (0.66 * (m + 0.2 + 0.6 * v(20))) / sides, e = b + (m % 2 ? 1 : -1) * (0.45 + 0.6 * v(21)), l = long * (0.3 + 0.2 * v(22)) * (1.25 - 0.6 * q), p = along(q), lift = 0.75 + 0.6 * v(23), end: V = [p[0] + Math.cos(e) * l * 0.7, p[1] + l * lift, p[2] + Math.sin(e) * l * 0.7];
        g.stem([p, end], (u) => 0.0013 * (1 - u) + 0.0005, 3, TILES.pale[0], (u) => 0.5 - 0.2 * u, () => 0.5); for (const [v0, up0] of [[0.15, 0.8], [0.68, 1.05]] as const) fan(add(p, add(end, p, -1), v0), e, up0, size * 1.1, lights);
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
    { seed: 11, bare: 0.48, reach: 0.22, limbs: 15, old: 1, bow: 0.014 }, { seed: 12, bare: 0.6, reach: 0.17, limbs: 13, old: 0.75, bow: 0.02 }, { seed: 13, bare: 0.3, reach: 0.25, limbs: 17, old: 0, bow: 0.006 },
  ] as const).map((t): Shape => ({ sort: 'pine', make: (full) => pine(t, full) })),
  ...([[21, 1], [22, 3], [23, 2]] as const).map(([seed, stems]): Shape => ({ sort: 'birch', make: (full) => birch(seed, stems, full) })),
];
/** How many shapes each sort has, and the number of its first. */
export const OF = { spruce: { first: 0, many: 4 }, pine: { first: 4, many: 3 }, birch: { first: 7, many: 3 } } as const;
/** Farthest from the trunk that a shape reaches. */
export const reachOf = (g: BufferGeometry) => { const p = g.attributes.position!, v = new Vector3(); let far = 0; for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); far = Math.max(far, Math.hypot(v.x, v.z)); } return far; };
