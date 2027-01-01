/**
 * Wooden houses, a church and boathouses of the Arctic coast, made in code. Each one is built where it stands: the foundation, posts and stairs
 * reach down to the real ground, and no two are the same. Houses near each other are merged, so a village costs one draw for each material.
 */
import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, Vector3, type Material, type Texture } from 'three';
import { attribute, max, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { weathered } from './weathered.ts';

/** 'painted-wood' also holds the snow that lies on a house, 'sheet' is corrugated roofing, and 'plain' is what is too small to show wear from a boat. */
const SKINS = ['painted-wood', 'timber', 'masonry', 'roof', 'sheet', 'plain', 'glass'] as const;
type Skin = (typeof SKINS)[number];
type Point = readonly [number, number, number];
/** Numbers that grow without being copied one by one. */
class Row<T extends Float32Array | Uint32Array> {
  list: T; size = 0;
  constructor(list: T) { this.list = list; }
  room(more: number): T { const need = this.size + more; if (need > this.list.length) { const old = this.list; this.list = new (old.constructor as new (n: number) => T)(Math.max(need, old.length * 2)); this.list.set(old.subarray(0, this.size)); } this.size = need; return this.list; }
  /** From this place on, without a copy. */
  from(n: number) { return this.list.subarray(n, this.size) as T; }
}
const row = () => new Row(new Float32Array(1 << 12));
/**
 * What is made of one thing. `spot`, `piece` and `span` are what `rooted` of weathered.ts would find for the wear; a test compares the two.
 * Here the pieces are known while they are built, `cuts` says where each one starts and which way a long one runs, so nobody has to look for them.
 */
class Part {
  readonly at = row(); readonly normal = row(); readonly colour = row(); readonly spot = row(); readonly piece = row(); readonly span = row(); readonly index = new Row(new Uint32Array(1 << 12));
  /** Where the present house starts. */ begin = 0; cuts: { from: number; along: Point | null }[] = []; whole = false;
  /** Two triangles for the four corners from `n` on. */
  square(n: number) { const k = this.index.size, list = this.index.room(6); list[k] = list[k + 3] = n; list[k + 1] = n + 1; list[k + 2] = list[k + 4] = n + 2; list[k + 5] = n + 3; }
  clear() { for (const r of [this.at, this.normal, this.colour, this.spot, this.piece, this.span, this.index]) r.size = 0; this.begin = 0; this.cuts = []; }
}

const TRIM = 0xd6d3c6, SNOW = 0xe4ecf2, WOOD = 0x6d5a45, GREY = 0x7b7264, IRON = 0x2b2f33, WARM = 0xffa53d;
const clamp = (v: number) => Math.max(0, Math.min(1, v)), smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** A quarter of a circle: 0 at the edge, 1 from `r` inwards. */
const round = (e: number, r: number) => { const t = 1 - clamp(e / r); return Math.sqrt(1 - t * t); };
const paints = new Map<number, Color>(), paintOf = (hex: number) => { let c = paints.get(hex); if (!c) paints.set(hex, c = new Color(hex)); return c; };
const dim = (hex: number, k: number) => { const f = (n: number) => Math.min(255, Math.round(((hex >> n) & 255) * k)) << n; return f(16) | f(8) | f(0); };
/** A place in the frame `f`, turned by `turn` around the vertical. */
const at = (f: Matrix4, x: number, y: number, z: number, turn = 0) => {
  const g = f.clone(), m = g.elements, c = Math.cos(turn), s = Math.sin(turn);
  for (let k = 0; k < 3; k++) { const a = m[k]!, b = m[k + 4]!, d = m[k + 8]!; m[k + 12]! += a * x + b * y + d * z; m[k] = a * c - d * s; m[k + 8] = a * s + d * c; } return g;
};
const OUT = -Math.PI / 2; // Turns the long side of a part, x, towards the front, z.

/** The corners of a box, numbered by x, y and z as ones, twos and fours, for each side in the order Z z X x Y y. */
const SIDES = [4, 5, 7, 6, 1, 0, 2, 3, 5, 1, 3, 7, 0, 4, 6, 2, 6, 7, 3, 2, 0, 1, 5, 4];
/** Collects the parts of the houses of one neighbourhood. */
class Kit {
  readonly parts = new Map<Skin, Part>();
  /** Snow is painted wood to the renderer, but it has no boards, so nobody has to look for them in it. */
  private readonly snow = new Part();
  private home = new Matrix4(); private foot = 0; private shift = 0; private seed = 1;
  private readonly eight = new Float64Array(24); private readonly p = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]; private readonly n = new Vector3(); private readonly e = new Vector3(); private readonly q = new Vector3();
  private readonly height: (x: number, z: number) => number;
  constructor(height: (x: number, z: number) => number) { this.height = height; }

  /** The next house. */
  start(home: Matrix4, seed: number) { this.home = home; this.seed = 7919 * (seed + 1); this.shift = seed * 3.7; for (let n = 0; n < 5; n++) this.random(); }
  random() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  /** Height of the ground below a place in the frame, measured from the floor. */
  ground(f: Matrix4, x: number, z: number) { const p = this.q.set(x, 0, z).applyMatrix4(f).applyMatrix4(this.home); return this.height(p.x, p.z) - this.home.elements[13]!; }
  /** Where the wear of foundations and stairs starts. */
  stand(y: number) { this.foot = y; }
  /** Moves what was built to its place, and gives every house boards and stains of its own. */
  finish() {
    const m = this.home.elements, a = m[0]!, c = m[2]!, d = m[8]!, x = m[12]!, y = m[13]!, z = m[14]!;
    for (const [skin, part] of [...this.parts, ['painted-wood', this.snow] as const]) {
      const at = part.at.from(part.begin * 3), normal = part.normal.from(part.begin * 3), many = at.length / 3; if (!many) continue;
      if (skin !== 'plain' && skin !== 'glass') this.mark(part, at, skin === 'timber' || skin === 'masonry' ? this.foot : 0);
      // A house only turns around the vertical, so there is no need for a whole matrix.
      for (let n = 0; n < at.length; n += 3) { const u = at[n]!, w = at[n + 2]!, i = normal[n]!, j = normal[n + 2]!; at[n] = a * u + d * w + x; at[n + 1]! += y; at[n + 2] = c * u + a * w + z; normal[n] = a * i + d * j; normal[n + 2] = c * i + a * j; }
      part.begin = part.at.size / 3; part.cuts = [];
    }
  }
  /** What the wear wants to know of each corner: its place, its place on its own piece with the longest side first, and how large the piece is. */
  private mark(part: Part, at: Float32Array, foot: number) {
    const many = at.length / 3, s0 = part.spot.size, p0 = part.piece.size, spot = part.spot.room(many * 3), piece = part.piece.room(many * 4), span = part.span.room(many * 4), shift = this.shift, cuts = part.cuts;
    for (let n = 0; n < many * 3; n += 3) { spot[s0 + n] = at[n]! + shift; spot[s0 + n + 1] = at[n + 1]! - foot; spot[s0 + n + 2] = at[n + 2]! + shift; }
    if (part === this.snow) { piece.fill(0, p0, p0 + many * 4); span.fill(1, p0, p0 + many * 4); return; }
    for (let i = 0; i < cuts.length; i++) {
      const { from, along } = cuts[i]!, first = s0 + (from - part.begin) * 3, last = s0 + ((i + 1 < cuts.length ? cuts[i + 1]!.from : part.at.size / 3) - part.begin) * 3;
      // The three ways of the piece, those of the room unless it slants.
      let ax = 1, ay = 0, az = 0, bx = 0, by = 1, bz = 0, cx = 0, cy = 0, cz = 1;
      if (along) { [ax, ay, az] = along; const flat = Math.hypot(ax, az); bx = az / flat; by = 0; bz = -ax / flat; cx = ay * bz; cy = az * bx - ax * bz; cz = -ay * bx; }
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, c0 = 1e9, c1 = -1e9, top = -1e9;
      for (let n = first; n < last; n += 3) { const x = spot[n]!, y = spot[n + 1]!, z = spot[n + 2]!, a = x * ax + y * ay + z * az, b = x * bx + y * by + z * bz, c = x * cx + y * cy + z * cz; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; if (c < c0) c0 = c; if (c > c1) c1 = c; if (y > top) top = y; }
      const A = (a1 - a0) / 2, B = (b1 - b0) / 2, C = (c1 - c0) / 2, am = (a0 + a1) / 2, bm = (b0 + b1) / 2, cm = (c0 + c1) / 2;
      // Which place each of them takes: the longest comes first.
      const ap = (B > A ? 1 : 0) + (C > A ? 1 : 0), bp = (A >= B ? 1 : 0) + (C > B ? 1 : 0), cp = 3 - ap - bp, mid = (k: number) => (k === ap ? am : k === bp ? bm : cm), v = Math.sin(mid(0) * 12.9 + mid(1) * 78.2 + mid(2) * 37.7 + Math.max(A, B, C) * 53.1) * 43758.5453, own = Math.floor((v - Math.floor(v)) * 1024);
      for (let n = first, o = p0 + ((first - s0) / 3) * 4; n < last; n += 3, o += 4) {
        const x = spot[n]!, y = spot[n + 1]!, z = spot[n + 2]!; piece[o + ap] = x * ax + y * ay + z * az - am; piece[o + bp] = x * bx + y * by + z * bz - bm; piece[o + cp] = x * cx + y * cy + z * cz - cm; piece[o + 3] = own;
        span[o + ap] = Math.max(A, 1e-3); span[o + bp] = Math.max(B, 1e-3); span[o + cp] = Math.max(C, 1e-3); span[o + 3] = top;
      }
    }
  }
  /** What is built in here belongs together, like the strips of a wall. `along` is the way it runs, if that is a slant. */
  whole(skin: Skin, build: () => void, along: Point | null = null) { const g = this.part(skin); g.cuts.push({ from: g.at.size / 3, along }); g.whole = true; build(); g.whole = false; }
  /** Everything that was built, one shape for each material. */
  shapes(): [Skin, BufferGeometry][] {
    const wood = this.part('painted-wood'), base = wood.at.size / 3; // The snow goes in with the wood.
    for (const k of ['at', 'normal', 'colour', 'spot', 'piece', 'span'] as const) { const from = wood[k].size, add = this.snow[k].from(0); wood[k].room(add.length).set(add, from); }
    { const from = wood.index.size, add = this.snow.index.from(0), list = wood.index.room(add.length); for (let n = 0; n < add.length; n++) list[from + n] = add[n]! + base; }
    const made = [...this.parts].filter(([, part]) => part.at.size).map(([skin, part]): [Skin, BufferGeometry] => {
      const g = new BufferGeometry(), set = (name: string, row: Row<Float32Array>, size: number) => g.setAttribute(name, new BufferAttribute(row.list.slice(0, row.size), size));
      set('position', part.at, 3); set('normal', part.normal, 3); set('color', part.colour, 3); if (part.spot.size) { set('spot', part.spot, 3); set('piece', part.piece, 4); set('span', part.span, 4); }
      return [skin, g.setIndex(new BufferAttribute(part.index.list.slice(0, part.index.size), 1))];
    });
    // The same room serves the next neighbourhood.
    for (const part of [...this.parts.values(), this.snow]) part.clear(); return made;
  }

  part(skin: Skin) { let g = this.parts.get(skin); if (!g) this.parts.set(skin, g = new Part()); return g; }
  /** Four corners against the clock, seen from outside. */
  quad(skin: Skin, f: Matrix4, corners: readonly [Point, Point, Point, Point], colour: number) {
    const g = this.part(skin), c = paintOf(colour), from = g.at.size, n = from / 3, [p0, p1, p2, p3] = this.p as [Vector3, Vector3, Vector3, Vector3], at = g.at.room(12), normal = g.normal.room(12), paint = g.colour.room(12);
    if (!g.whole) g.cuts.push({ from: n, along: null });
    for (let i = 0; i < 4; i++) { const p = this.p[i]!, a = corners[i]!; p.set(a[0], a[1], a[2]).applyMatrix4(f); at[from + i * 3] = p.x; at[from + i * 3 + 1] = p.y; at[from + i * 3 + 2] = p.z; }
    const m = this.n.subVectors(p2, p0).cross(this.e.subVectors(p3, p1)).normalize();
    for (let i = from; i < from + 12; i += 3) { normal[i] = m.x; normal[i + 1] = m.y; normal[i + 2] = m.z; paint[i] = c.r; paint[i + 1] = c.g; paint[i + 2] = c.b; }
    g.square(n);
  }
  /** A box from corner to corner. `leave` names sides that nobody can see: x X y Y z Z. */
  box(skin: Skin, f: Matrix4, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: number, leave = '') {
    const g = this.part(skin), c = paintOf(colour), m = f.elements, w = this.eight, X = x1 - x0, Y = y1 - y0, Z = z1 - z0;
    // A long thing that slants, like a rail beside stairs, has its grain along itself.
    if (!g.whole) {
      const a = Math.abs(X), b = Math.abs(Y), d = Math.abs(Z), k = a >= b && a >= d ? 0 : b >= d ? 4 : 8, l = Math.max(a, b, d), u = m[k]!, v = m[k + 1]!, q = m[k + 2]!;
      g.cuts.push({ from: g.at.size / 3, along: l * l > 0.9 * (a * a + b * b + d * d) && Math.max(Math.abs(u), Math.abs(v), Math.abs(q)) <= 0.9995 && Math.hypot(u, q) >= 1e-3 ? [u, v, q] : null });
    }
    for (let n = 0; n < 8; n++) { const x = n & 1 ? x1 : x0, y = n & 2 ? y1 : y0, z = n & 4 ? z1 : z0; for (let k = 0; k < 3; k++) w[n * 3 + k] = m[k]! * x + m[k + 4]! * y + m[k + 8]! * z + m[k + 12]!; }
    for (let i = 0; i < 6; i++) {
      if (leave.includes('ZzXxYy'[i]!)) continue;
      const from = g.at.size, n = from / 3, at = g.at.room(12), normal = g.normal.room(12), paint = g.colour.room(12), o = (i >> 1) === 0 ? 8 : (i >> 1) === 1 ? 0 : 4, way = i & 1 ? -1 : 1;
      for (let q = 0; q < 4; q++) { const e = SIDES[i * 4 + q]! * 3, t = from + q * 3; for (let k = 0; k < 3; k++) { at[t + k] = w[e + k]!; normal[t + k] = m[o + k]! * way; } paint[t] = c.r; paint[t + 1] = c.g; paint[t + 2] = c.b; }
      g.square(n);
    }
  }
  /** A beam between two points, `w` wide and `h` high. */
  beam(skin: Skin, f: Matrix4, a: Point, b: Point, w: number, h: number, colour: number, leave = '') {
    const from = new Vector3(...a), z = new Vector3(...b).sub(from), long = z.length(); z.normalize(); const x = new Vector3(0, 1, 0).cross(z); if (x.lengthSq() < 1e-4) x.set(1, 0, 0); x.normalize();
    this.box(skin, f.clone().multiply(new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z).setPosition(from)), -w / 2, w / 2, -h / 2, h / 2, 0, long, colour, leave);
  }
  /** Rings of points, one above the other, each against the clock seen from above, joined flat. */
  rings(skin: Skin, f: Matrix4, rings: readonly (readonly Point[])[], colour: number) {
    this.whole(skin, () => { for (let i = 1; i < rings.length; i++) { const a = rings[i - 1]!, b = rings[i]!; for (let j = 0; j < a.length; j++) { const k = (j + 1) % a.length; this.quad(skin, f, [a[j]!, a[k]!, b[k]!, b[j]!], colour); } } });
  }
  /** A round pipe that stands. */
  tube(skin: Skin, f: Matrix4, x: number, z: number, profile: readonly (readonly [number, number])[], colour: number, sides = 8) {
    this.rings(skin, f, profile.map(([r, y]) => Array.from({ length: sides }, (_, n): Point => { const a = -(n / sides) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; })), colour);
  }
  /** Soft snow: a sheet of points, rows outwards or down and columns to the right, seen from above. Squares for which `keep` is false are left out. */
  sheet(f: Matrix4, rows: number, columns: number, point: (i: number, j: number, p: Vector3) => void, shade: (i: number, j: number) => number, keep: (i: number, j: number) => boolean) {
    const many = rows * columns, at = new Float32Array(many * 3), normal = new Float32Array(many * 3), kept = new Uint8Array(many), g = this.snow, c = paintOf(SNOW), faces = new Int32Array(many * 6), p = this.e; let count = 0;
    for (let i = 0, k = 0; i < rows; i++) for (let j = 0; j < columns; j++, k++) { point(i, j, p); p.applyMatrix4(f); at[k * 3] = p.x; at[k * 3 + 1] = p.y; at[k * 3 + 2] = p.z; kept[k] = keep(i, j) ? 1 : 0; }
    const face = (x: number, y: number, z: number) => {
      const a = x * 3, b = y * 3, c = z * 3, ux = at[b]! - at[a]!, uy = at[b + 1]! - at[a + 1]!, uz = at[b + 2]! - at[a + 2]!, vx = at[c]! - at[a]!, vy = at[c + 1]! - at[a + 1]!, vz = at[c + 2]! - at[a + 2]!, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      normal[a]! += nx; normal[a + 1]! += ny; normal[a + 2]! += nz; normal[b]! += nx; normal[b + 1]! += ny; normal[b + 2]! += nz; normal[c]! += nx; normal[c + 1]! += ny; normal[c + 2]! += nz; faces[count++] = x; faces[count++] = y; faces[count++] = z;
    };
    for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < columns; j++) { const k = i * columns + j; if (kept[k]! || kept[k + 1]! || kept[k + columns]! || kept[k + columns + 1]!) { face(k, k + columns + 1, k + 1); face(k, k + columns, k + columns + 1); } }
    // Only the corners that a square uses go into the shape.
    const use = new Int32Array(many), from = g.at.size, first = from / 3; let slot = g.index.size, used = 0; const index = g.index.room(count);
    for (let k = 0; k < count; k++) { const m = faces[k]!; if (!use[m]) use[m] = ++used; index[slot++] = first + use[m]! - 1; }
    const a = g.at.room(used * 3), n = g.normal.room(used * 3), q = g.colour.room(used * 3);
    for (let m = 0; m < many; m++) if (use[m]) {
      const o = from + (use[m]! - 1) * 3, i = m * 3, x = normal[i]!, y = normal[i + 1]!, z = normal[i + 2]!, l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1), row = Math.floor(m / columns), t = shade(row, m - row * columns);
      a[o] = at[i]!; a[o + 1] = at[i + 1]!; a[o + 2] = at[i + 2]!; n[o] = x * l; n[o + 1] = y * l; n[o + 2] = z * l; q[o] = c.r * t; q[o + 1] = c.g * t; q[o + 2] = c.b * t;
    }
  }
}

interface Hole { wall: Side; /** Middle, foot, width and height. */ u: number; v: number; w: number; h: number; kind?: 'window' | 'door' | 'louvre' | 'gate'; arch?: boolean; colour?: number }
type Side = 'front' | 'back' | 'left' | 'right';
interface Look { colour: number; trim: number; roof: number; stone: number; /** How the panes are divided. */ panes: 0 | 1 | 2 | 3; /** Chance of light behind a window. */ lit: number; /** Snow on the roof in metres. */ snow: number; metal: boolean }

/** Outlines of a wall: the hole goes up to here at this place. */
const topOf = (o: Hole, u: number) => o.arch ? o.v + o.h - o.w / 2 + Math.sqrt(Math.max(0, (o.w / 2) ** 2 - (u - o.u) ** 2)) : o.v + o.h;
const cutsOf = (o: Hole) => o.arch ? Array.from({ length: 9 }, (_, n) => o.u - Math.cos((n / 8) * Math.PI) * o.w / 2) : [o.u - o.w / 2, o.u + o.w / 2];

/** A wall with holes, in strips between the edges of the holes. */
function wall(k: Kit, f: Matrix4, half: number, top: (u: number) => number, holes: readonly Hole[], look: Look, foot = 0) {
  const cuts = [-half, 0, half, ...holes.flatMap(cutsOf)].sort((a, b) => a - b).filter((v, n, all) => !n || v - all[n - 1]! > 1e-5);
  k.whole('painted-wood', () => { for (let n = 1; n < cuts.length; n++) {
    const a = cuts[n - 1]!, b = cuts[n]!, m = (a + b) / 2; let l = foot, r = foot;
    for (const o of holes.filter((o) => Math.abs(m - o.u) < o.w / 2).sort((p, q) => p.v - q.v)) { if (o.v > l + 1e-3) k.quad('painted-wood', f, [[a, l, 0], [b, r, 0], [b, o.v, 0], [a, o.v, 0]], look.colour); l = topOf(o, a); r = topOf(o, b); }
    k.quad('painted-wood', f, [[a, l, 0], [b, r, 0], [b, top(b), 0], [a, top(a), 0]], look.colour);
  } });
  for (const o of holes) opening(k, f, o, look);
}

/** What fills a hole: the wood in the depth of the wall, the frame, the glass or the door, and the boards around it. */
function opening(k: Kit, f: Matrix4, o: Hole, look: Look) {
  const kind = o.kind ?? 'window', x0 = o.u - o.w / 2, x1 = o.u + o.w / 2, y0 = o.v, y1 = o.v + o.h, deep = kind === 'gate' ? 0.06 : 0.11, trim = look.trim, shade = dim(trim, 0.8), cuts = cutsOf(o), edge = 0.11;
  const spring = o.arch ? y1 - o.w / 2 : y1;
  // The sides of the hole. Parts that touch are a few millimetres apart, so that each is a board of its own to its wear.
  k.quad('painted-wood', f, [[x0, spring, -deep], [x0, spring, 0.002], [x0, y0, 0.002], [x0, y0, -deep]], shade); k.quad('painted-wood', f, [[x1, spring, 0.002], [x1, spring, -deep], [x1, y0, -deep], [x1, y0, 0.002]], shade); k.quad('painted-wood', f, [[x0, y0, 0.004], [x1, y0, 0.004], [x1, y0, -deep - 0.002], [x0, y0, -deep - 0.002]], shade);
  for (let n = 1; n < cuts.length; n++) { const a = cuts[n - 1]!, b = cuts[n]!; k.quad('painted-wood', f, [[a, topOf(o, a), -deep - 0.004], [b, topOf(o, b), -deep - 0.004], [b, topOf(o, b), 0.006], [a, topOf(o, a), 0.006]], dim(trim, 0.62)); }
  const fill = (skin: Skin, colour: (n: number) => number, z = -deep, from = y0) => { for (let n = 1; n < cuts.length; n++) { const a = cuts[n - 1]!, b = cuts[n]!; k.quad(skin, f, [[a, from, z], [b, from, z], [b, topOf(o, b), z], [a, topOf(o, a), z]], colour(n)); } };
  if (kind === 'window') {
    const lit = k.random() < look.lit, curtain = k.random();
    if (o.arch) fill('glass', () => (lit ? WARM : 0x10181d));
    else {
      // Curtains at the sides or a blind behind the glass, seen as paler parts of the pane.
      const inside = lit ? WARM : k.random() < 0.5 ? 0x0f171c : 0x161d20, cloth = lit ? 0xffbf73 : 0x4d5352, c = curtain < 0.45 ? o.w * (0.14 + k.random() * 0.1) : 0, blind = curtain > 0.8 ? o.h * (0.25 + k.random() * 0.3) : 0;
      if (c) { k.quad('glass', f, [[x0, y0, -deep], [x0 + c, y0, -deep], [x0 + c * 1.25, y1, -deep], [x0, y1, -deep]], cloth); k.quad('glass', f, [[x1 - c, y0, -deep], [x1, y0, -deep], [x1, y1, -deep], [x1 - c * 1.25, y1, -deep]], cloth); }
      k.quad('glass', f, [[x0 + c, y0, -deep], [x1 - c, y0, -deep], [x1 - c * 1.25, y1 - blind, -deep], [x0 + c * 1.25, y1 - blind, -deep]], inside); if (blind) k.quad('glass', f, [[x0, y1 - blind, -deep], [x1, y1 - blind, -deep], [x1, y1, -deep], [x0, y1, -deep]], cloth);
    }
    const s = 0.055, z = -deep + 0.045, bar = (a: number, b: number, c: number, d: number) => k.box('painted-wood', f, a, b, c, d, -deep, z, trim, 'z');
    bar(x0, x0 + s, y0, spring); bar(x1 - s, x1, y0, spring); bar(x0 + s, x1 - s, y0 + 0.002, y0 + s); if (!o.arch) bar(x0 + s, x1 - s, y1 - s, y1 - 0.002);
    bar(o.u - 0.028, o.u + 0.028, y0 + s, y1 - s);
    const across = o.arch ? [0.33, 0.66] : [[], [0.68], [0.36, 0.68], [0.5]][look.panes]!; for (const t of across) bar(x0 + s, x1 - s, y0 + (spring - y0) * t - 0.02, y0 + (spring - y0) * t + 0.02);
  } else if (kind === 'louvre') {
    fill('plain', () => 0x191b1c); for (let y = y0 + 0.1; y < y1 - 0.08; y += 0.17) { const e = o.arch && y > spring ? Math.sqrt(Math.max(0, (o.w / 2) ** 2 - (y - spring) ** 2)) : o.w / 2; if (e > 0.08) k.quad('painted-wood', f, [[o.u - e, y - 0.06, -0.01], [o.u + e, y - 0.06, -0.01], [o.u + e, y + 0.08, -deep], [o.u - e, y + 0.08, -deep]], shade); }
  } else {
    const leaf = o.colour ?? 0x3a4a4c, two = o.w > 1.2, z = -deep + 0.02;
    fill('plain', () => dim(leaf, 0.72));
    for (const [a, b] of two ? [[x0, o.u - 0.012], [o.u + 0.012, x1]] as const : [[x0, x1]] as const) {
      if (kind === 'gate') { // Upright planks held by ledges and a brace.
        const n = Math.round((b - a) / 0.19); for (let i = 0; i < n; i++) k.box('plain', f, a + ((b - a) * i) / n + 0.008, a + ((b - a) * (i + 1)) / n - 0.008, y0 + 0.05, y1 - 0.02, -deep, z, dim(leaf, 0.88 + k.random() * 0.24), 'zyY');
        for (const y of [y0 + 0.4, y1 - 0.45]) { k.box('plain', f, a + 0.05, b - 0.05, y, y + 0.16, z, z + 0.035, dim(leaf, 0.8), 'z'); k.box('plain', f, a < o.u - 0.1 ? a : b - 0.5, a < o.u - 0.1 ? a + 0.5 : b, y + 0.05, y + 0.11, z + 0.035, z + 0.05, IRON, 'z'); }
        k.beam('plain', f, [a + 0.1, y0 + 0.5, z + 0.017], [b - 0.1, y1 - 0.4, z + 0.017], 0.035, 0.14, dim(leaf, 0.8)); continue;
      }
      const high = o.arch ? spring : y1; // Rails and stiles around sunk panels, with a small pane at eye height.
      for (const [p, q, r, s] of [[a, a + 0.12, y0, high], [b - 0.12, b, y0, high], [a + 0.12, b - 0.12, y0, y0 + 0.2], [a + 0.12, b - 0.12, y0 + 0.82, y0 + 0.95], [a + 0.12, b - 0.12, high - 0.14, high]] as const) k.box('plain', f, p, q, r, s, -deep, z + 0.02, leaf, 'z');
      if (!o.arch) { k.quad('glass', f, [[a + 0.12, y0 + 1.2, -deep + 0.008], [b - 0.12, y0 + 1.2, -deep + 0.008], [b - 0.12, high - 0.14, -deep + 0.008], [a + 0.12, high - 0.14, -deep + 0.008]], 0x10181d); k.box('plain', f, a + 0.12, b - 0.12, y0 + 1.1, y0 + 1.2, -deep, z + 0.02, leaf, 'z'); }
      const h = two ? (a < o.u - 0.1 ? b - 0.07 : a + 0.07) : a + 0.08; k.box('plain', f, h - 0.015, h + 0.015, y0 + 0.92, y0 + 1.12, z + 0.02, z + 0.07, 0x9a8f6d, 'z');
    }
    k.box('timber', f, x0 - 0.02, x1 + 0.02, y0 - 0.05, y0 + 0.03, -deep, 0.09, GREY, 'zy');
  }
  // Boards around it, the upper one with a drip edge, and a sill that throws off the water.
  const proud = 0.035, foot = kind === 'window' || kind === 'louvre' ? y0 : y0 - 0.02;
  k.box('painted-wood', f, x0 - edge, x0, foot, spring - 0.002, -0.003, proud, trim, 'zy'); k.box('painted-wood', f, x1, x1 + edge, foot, spring - 0.002, -0.003, proud, trim, 'zy');
  if (o.arch) for (let n = 1; n < cuts.length; n++) {
    const a = ((n - 1) / 8) * Math.PI, b = (n / 8) * Math.PI, r = o.w / 2, R = r + edge, p = (t: number, q: number, z: number): Point => [o.u - Math.cos(t) * q, spring + Math.sin(t) * q, z];
    k.quad('painted-wood', f, [p(b, r, proud), p(b, R, proud), p(a, R, proud), p(a, r, proud)], trim); k.quad('painted-wood', f, [p(a, R, 0), p(a, R, proud), p(b, R, proud), p(b, R, 0)], trim);
  } else { k.box('painted-wood', f, x0 - edge - 0.02, x1 + edge + 0.02, y1, y1 + edge + 0.02, 0, proud + 0.01, trim, 'z'); k.box('painted-wood', f, x0 - edge - 0.05, x1 + edge + 0.05, y1 + edge + 0.02, y1 + edge + 0.05, 0, 0.085, shade, 'z'); }
  if (kind === 'window' || kind === 'louvre') {
    k.box('painted-wood', f, x0 - edge - 0.04, x1 + edge + 0.04, y0 - 0.07, y0, -0.02, 0.1, trim, 'z'); k.box('painted-wood', f, x0 - edge, x1 + edge, y0 - 0.17, y0 - 0.07, 0, proud, trim, 'zY');
    if (kind === 'window' && k.random() < 0.45) k.box('painted-wood', f, x0 + 0.02, x1 - 0.05 - k.random() * o.w * 0.4, y0, y0 + 0.035, -deep, 0.075, SNOW, 'zy');
  }
}

/** Where the snow has gone from a roof: 1 is all there. `x` along the roof, `s` down the slope with the side as its sign, `thin` is what the wind did there. */
type Kept = (x: number, s: number, thin: number) => number;
/** Soft hills along a roof, for all places of a net at once: waves of sums are made of waves of the parts, so only the edges of the net need a sine. */
function drifts(xs: readonly number[], ss: readonly number[], p: number) {
  const out = new Float64Array(xs.length * ss.length);
  for (const [a, b, c, high] of [[1.1, 0, p, 1], [-0.6, 1.7, p * 2.3, 1], [2.9, 1.3, p * 4.1, 0.6], [-3.7, 4.3, p, 0.4]] as const) {
    const sin = xs.map((x) => Math.sin(x * a + c)), cos = xs.map((x) => Math.cos(x * a + c)); let n = 0;
    for (const s of ss) { const u = (Math.cos(s * b) * high) / 3, v = (Math.sin(s * b) * high) / 3; for (let i = 0; i < xs.length; i++) out[n++]! += sin[i]! * u + cos[i]! * v; }
  }
  return out;
}

/** Snow that lies on a roof from slope distance `from` to `to`, rounded where it ends and gone where the roof was warm or it slid off. */
function blanket(k: Kit, f: Matrix4, half: number, from: number, to: number, tilt: number, y: number, deep: number, wind: readonly [mid: number, along: number, down: number, phase: number], kept: Kept) {
  const lay = (a: number, b: number, soft: boolean, step: number) => { const near = [0, 0.025, 0.08, 0.17, 0.3], long = b - a, l = soft ? near.map((v) => a + v) : [a], r = near.map((v) => b - v).reverse(), n = Math.max(1, Math.round((long - (soft ? 0.6 : 0.3)) / step)), s = l[l.length - 1]!, e = r[0]!; for (let i = 1; i < n; i++) l.push(s + ((e - s) * i) / n); return [...l, ...r]; };
  const xs = lay(-half, half, true, Math.max(0.29, half / 18)), ss = lay(from, to, from < 0, 0.27), phase = k.random() * 9, sin = Math.sin(tilt), cos = Math.cos(tilt), wide = xs.length, T = new Float64Array(wide * ss.length), high = drifts(xs, ss, phase), thin = drifts(xs.map((x) => (x + wind[0]) * wind[1]), ss.map((s) => s * wind[2]), wind[3]);
  const side = xs.map((x) => round(half - Math.abs(x), 0.24));
  ss.forEach((s, i) => { const end = round(Math.min(to - s, from < 0 ? s - from : 9), 0.2); for (let j = 0, n = i * wide; j < wide; j++, n++) { const keep = kept(xs[j]!, s, thin[n]!); T[n] = deep * (1 + 0.45 * high[n]!) * side[j]! * end * round(keep, 1) - 0.035 - 0.07 * (1 - keep); } });
  k.sheet(f, ss.length, xs.length, (i, j, p) => {
    const s = ss[i]!, t = T[i * wide + j]!, hang = 0.07 * smooth(0.35, 0, to - Math.abs(s)) * clamp(1 + Math.min(0, t + 0.035) * 9), far = Math.abs(s) + hang - 0.07;
    p.set(xs[j]! * (1 + (0.02 * Math.max(0, t)) / half), y - Math.sqrt(far * far + (from < 0 ? 0.03 : 0)) * sin + t - (Math.min(to - Math.abs(s), 9) < 0.01 ? 0.05 : 0), Math.sign(s) * Math.max(0, far) * cos);
  }, (i, j) => 0.9 + 0.1 * smooth(-0.02, deep * 0.6, T[i * wide + j]!), (i, j) => T[i * wide + j]! > -0.02);
}

interface Roof { w: number; d: number; h: number; rise: number; look: Look; eave?: number; over?: number; /** Snow that has slid from this side, 0 for none. */ slid?: number; warm?: readonly (readonly [number, number])[]; gutter?: boolean; snow?: number; /** The inner end joins something, so it has no gable board there. */ joined?: 'left' | 'right' }
/** A roof with its ridge along x: a thick deck with roofing, boards along the gables, boxed eaves, gutters, and snow. */
function roof(k: Kit, f: Matrix4, { w, d, h, rise, look, eave = 0.36, over = 0.32, slid = 0, warm = [], gutter = true, snow = look.snow, joined }: Roof) {
  const tilt = Math.atan2(rise, d / 2), sin = Math.sin(tilt), cos = Math.cos(tilt), long = Math.hypot(d / 2, rise) + eave / cos, T = 0.13, up = T * Math.tan(tilt), top = h + rise, X = w / 2 + over, x0 = joined === 'left' ? -w / 2 : -X, x1 = joined === 'right' ? w / 2 : X;
  for (const side of [1, -1]) {
    // The slope as a frame: x along the roof, y up the slope, z out of it.
    const r = f.clone().multiply(new Matrix4().makeBasis(new Vector3(side, 0, 0), new Vector3(0, sin, -side * cos), new Vector3(0, cos, side * sin)).setPosition(0, top, 0)), a = side > 0 ? x0 : -x1, b = side > 0 ? x1 : -x0;
    k.quad(look.metal ? 'sheet' : 'roof', r, [[a, -long, T], [b, -long, T], [b, up, T], [a, up, T]], look.roof); k.quad('painted-wood', r, [[b, -long, 0], [a, -long, 0], [a, 0, 0], [b, 0, 0]], dim(look.trim, 0.8));
    k.box('painted-wood', r, a, b, -long - 0.03, -long, -0.05, T, look.trim, 'Y');
    for (const [e, way] of [[a, -1], [b, 1]] as const) {
      if (joined && e === (side > 0 ? (joined === 'left' ? a : b) : joined === 'left' ? b : a)) continue;
      k.box('painted-wood', r, Math.min(e, e + way * 0.035), Math.max(e, e + way * 0.035), -long - 0.05, up, -0.13, T + 0.01, look.trim); k.box('painted-wood', r, Math.min(e, e + way * 0.06), Math.max(e, e + way * 0.06), -long - 0.06, up + 0.01, T - 0.055, T + 0.022, dim(look.trim, 0.9));
    }
    if (gutter) {
      const z = side * (d / 2 + eave + 0.09), y = h - (eave * rise) / (d / 2) + 0.02, c = IRON, q = 0.06;
      const out: Point[] = [[0, 0, -q], [0, -q * 0.75, -q * 0.7], [0, -q, 0], [0, -q * 0.75, q * 0.7], [0, 0, q]], g = at(f, 0, y, z, side > 0 ? 0 : Math.PI), G = X - 0.02;
      for (let n = 1; n < out.length; n++) { const p = out[n - 1]!, s = out[n]!; k.quad('plain', g, [[-G, p[1], p[2]], [G, p[1], p[2]], [G, s[1], s[2]], [-G, s[1], s[2]]], c); k.quad('plain', g, [[-G, s[1], s[2]], [G, s[1], s[2]], [G, p[1], p[2]], [-G, p[1], p[2]]], 0x1b1e20); }
      const x = side * (joined === 'right' ? -1 : 1) * (w / 2 - 0.12), wallZ = side * (d / 2 + 0.07), low = Math.max(k.ground(f, x, wallZ) + 0.15, -2); // A pipe from the gutter to the wall and down.
      k.beam('plain', f, [x, y - 0.05, z], [x, y - 0.32, wallZ], 0.07, 0.07, c); k.beam('plain', f, [x, y - 0.3, wallZ], [x, low, wallZ], 0.07, 0.07, c); k.beam('plain', f, [x, low, wallZ], [x, low - 0.06, wallZ + side * 0.1], 0.07, 0.07, c);
    }
  }
  if (snow > 0) {
    const p = k.random() * 20, s0 = long * (0.42 + k.random() * 0.25), xa = (k.random() - 0.75) * w * 0.7, wide = w * (0.35 + k.random() * 0.4), bare = 0.62 + k.random() * 0.3;
    const kept: Kept = (x, s, thin) => {
      let m = smooth(-0.25, 0.1, bare + thin); // The wind has it thin in places.
      if (slid && s * slid > s0 - 0.9 && x > xa - 0.5 && x < xa + wide + 0.5) { const e = s0 + 0.32 * Math.sin(x * 1.3 + p) + 0.14 * Math.sin(x * 4.1 + p * 3) - Math.abs(s), side = Math.min(x - xa, xa + wide - x) + 0.12 * Math.sin(s * 5 + p); m = Math.min(m, 1 - smooth(-0.08, 0.34, Math.min(-e, side))); }
      for (const [wx, ws] of warm) if (Math.abs(x - wx) < 0.8 && Math.abs(s - ws) < 1.9) { const down = (s - ws) * Math.sign(ws || 1); m = Math.min(m, smooth(0.42, 0.72, Math.hypot(x - wx, down > 0 ? down * 0.42 : down) + 0.05 * Math.sin(x * 9 + s * 7))); }
      return m;
    };
    const mid = (x0 + x1) / 2; blanket(k, at(f, mid, 0, 0), (x1 - x0) / 2 + 0.03, -long - 0.03, long + 0.03, tilt, top + T / cos, snow, [mid, 0.8, 0.7, p], (x, s, thin) => kept(x + mid, s, thin));
    // A few icicles where water drips from the snow.
    for (const side of [1, -1]) if (gutter && k.random() < 0.7) { let x = -X + 0.3 + k.random() * w * 0.5; for (let n = 0; n < 9 && x < X - 0.2; n++, x += 0.1 + k.random() * 0.3) { const y = h - (eave * rise) / (d / 2) - 0.03; k.tube('plain', f, x, side * (d / 2 + eave + 0.1), [[0.004, y - 0.12 - k.random() ** 2 * 0.42], [0.024, y]], 0xc3dbe6, 3); } }
  }
  return { tilt, top: top + T / cos, long };
}

interface Volume extends Roof { holes?: readonly Hole[]; leave?: readonly Side[]; /** Has a foundation. */ base?: boolean; foot?: number }
/** Walls with a roof. */
function volume(k: Kit, f: Matrix4, v: Volume) {
  const { w, d, h, rise, look, holes = [], leave = [], base = true, foot = 0 } = v, walls: [Side, Matrix4, number, (u: number) => number][] = [
    ['front', at(f, 0, 0, d / 2), w / 2, () => h], ['back', at(f, 0, 0, -d / 2, Math.PI), w / 2, () => h],
    ['right', at(f, w / 2, 0, 0, Math.PI / 2), d / 2, (u) => h + rise * (1 - Math.abs(u) / (d / 2))], ['left', at(f, -w / 2, 0, 0, OUT), d / 2, (u) => h + rise * (1 - Math.abs(u) / (d / 2))]];
  for (const [side, g, half, top] of walls) if (!leave.includes(side)) {
    wall(k, g, half, top, holes.filter((o) => o.wall === side), look, foot);
    for (const e of [-1, 1]) { const a = e * half, b = e * (half - 0.13); k.box('painted-wood', g, Math.min(a, b) - (e < 0 ? 0.028 : 0), Math.max(a, b) + (e > 0 ? 0.028 : 0), foot, h + (side === 'left' || side === 'right' ? 0.04 : 0), 0, 0.028, look.trim, 'z'); }
    if (base) { // A board that throws the rain clear of the foundation, and the foundation itself down to the ground.
      const holesHere = holes.filter((o) => o.wall === side && o.kind && o.kind !== 'louvre' && o.v < 0.1), cuts = [-half - 0.03, ...holesHere.flatMap((o) => [o.u - o.w / 2 - 0.11, o.u + o.w / 2 + 0.11]), half + 0.03].sort((a, b) => a - b);
      for (let n = 0; n < cuts.length; n += 2) k.box('painted-wood', g, cuts[n]!, cuts[n + 1]!, -0.05, 0.14, 0, 0.045, dim(look.trim, 0.95), 'z');
      const n = Math.max(2, Math.round(half * 1.4)), at0 = (i: number) => -half + 0.04 + ((half - 0.04) * 2 * i) / n;
      k.whole('masonry', () => { for (let i = 0; i < n; i++) { const a = at0(i), b = at0(i + 1), l = Math.min(-0.1, k.ground(g, a, 0)) - 0.35, r = Math.min(-0.1, k.ground(g, b, 0)) - 0.35; k.quad('masonry', g, [[a, l, -0.04], [b, r, -0.04], [b, 0.02, -0.04], [a, 0.02, -0.04]], look.stone); if (i % 3 === 1 && Math.max(l, r) < -0.75) { k.box('plain', g, a + 0.1, a + 0.52, -0.33, -0.15, -0.04, -0.02, 0x23272a, 'z'); k.box('painted-wood', g, a + 0.06, a + 0.56, -0.36, -0.33, -0.04, 0, look.trim, 'z'); } } });
    }
  }
  if (base) banked(k, f, w, d);
  return roof(k, f, v);
}

/** Snow that the wind has left against the foot of the walls: long, low banks that run out softly. */
function banked(k: Kit, f: Matrix4, w: number, d: number) {
  const loop: [number, number, number, number, number][] = [], X = w / 2 - 0.06, Z = d / 2 - 0.06; let far = 0;
  // Along each wall, and in a quarter of a circle around each corner.
  for (const [ax, az, bx, bz, turn] of [[-X, Z, X, Z, 0], [X, Z, X, -Z, 1], [X, -Z, -X, -Z, 2], [-X, -Z, -X, Z, 3]] as const) {
    const long = Math.hypot(bx - ax, bz - az), n = Math.ceil(long / 0.4), a = (turn * Math.PI) / 2;
    for (let i = 0; i <= n; i++) loop.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, Math.sin(a), Math.cos(a), far + (long * i) / n]);
    for (const q of [0.25, 0.5, 0.75]) loop.push([bx, bz, Math.sin(a + (q * Math.PI) / 2), Math.cos(a + (q * Math.PI) / 2), far + long]); far += long;
  }
  loop.push([...loop[0]!.slice(0, 4), far] as unknown as [number, number, number, number, number]);
  const p = k.random() * 9, turns = Math.round(far / 5.5) * 2 * Math.PI, out = [0, 0.12, 0.25, 0.38, 0.5, 0.6], high = out.map((o) => 0.5 + 0.5 * Math.cos((o / 0.6) * Math.PI)), n = loop.length - 1;
  // Waves that close where they began. Between two banks the sheet lies well below the ground, whose drawn surface is a little coarser than its height.
  const deep = loop.map(([, , , , s]) => 0.62 * smooth(-0.7, 1.3, Math.sin((s / far) * turns + p) + 0.5 * Math.sin((s / far) * turns * 2 + p * 2.7)) - 0.24);
  // Snow fills the small hollows, so it lies on the mean of the ground around it.
  const low = out.map((o) => { const own = loop.map(([x, z, nx, nz]) => k.ground(f, x + nx * o, z + nz * o)); return own.map((_, j) => { let sum = 0; for (let e = -3; e <= 3; e++) sum += own[(j + e + n) % n]!; return sum / 7; }); });
  k.sheet(f, out.length, loop.length, (i, j, p) => { const [x, z, nx, nz] = loop[j]!, t = deep[j]!; p.set(x + nx * out[i]!, low[i]![j]! + (t > 0 ? t * high[i]! : t) - 0.2 * (i / (out.length - 1)) ** 3, z + nz * out[i]!); }, () => 0.98, (_, j) => deep[j]! > -0.2);
}

/** A flight of open wooden steps that goes down along z of the frame, from its foot at the frame's height of 0. Returns how far it goes. */
function stairs(k: Kit, f: Matrix4, wide: number, room: number, colour: number) {
  let n = 1; while (n < 24 && -0.17 * n > k.ground(f, 0, n * 0.27) + 0.05) n++;
  const run = Math.min(0.27, room / Math.max(1, n)), low = k.ground(f, 0, n * run), rise = Math.min(0.24, -low / n);
  for (let i = 1; i < n; i++) k.box('timber', f, -wide / 2, wide / 2, -i * rise - 0.045, -i * rise, (i - 1) * run, i * run + 0.03, dim(GREY, 0.9 + (i % 3) * 0.08));
  for (const e of [-1, 1]) {
    const x = e * (wide / 2 - 0.03), end = n * run; k.beam('timber', f, [x, -0.12, 0], [x, -n * rise - 0.12, end], 0.05, 0.24, dim(GREY, 0.8));
    if (n > 2) { k.beam('painted-wood', f, [x, 0.9, 0], [x, 0.9 - (n - 1) * rise, end - run], 0.05, 0.08, colour); k.beam('painted-wood', f, [x, 0.48, 0], [x, 0.48 - (n - 1) * rise, end - run], 0.035, 0.06, colour); k.box('painted-wood', f, x - 0.045, x + 0.045, -n * rise, 0.96 - (n - 1) * rise, end - run - 0.045, end - run + 0.045, colour, 'y'); }
  }
  return n * run;
}
/** A railing with upright bars between two places on a deck. */
function railing(k: Kit, f: Matrix4, ax: number, az: number, bx: number, bz: number, colour: number) {
  const long = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(long / 0.17)); if (long < 0.3) return;
  k.beam('painted-wood', f, [ax, 0.95, az], [bx, 0.95, bz], 0.08, 0.05, colour); k.beam('painted-wood', f, [ax, 0.14, az], [bx, 0.14, bz], 0.04, 0.05, colour);
  for (let i = 1; i < n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; k.box('painted-wood', f, x - 0.02, x + 0.02, 0.14, 0.94, z - 0.02, z + 0.02, colour, 'yY'); }
  if (long > 1.2) k.beam('painted-wood', f, [ax + (bx - ax) * 0.08, 0.985, az + (bz - az) * 0.08], [bx - (bx - ax) * 0.3, 0.985, bz - (bz - az) * 0.3], 0.07, 0.03, SNOW, 'y');
}
interface Porch { /** Middle on the front wall, width and depth. */ x: number; w: number; d: number; cover: 'shed' | 'gable' | 'none'; /** Where the door is, on the wall. */ door: number; /** Which way the steps go, and how much room they have. */ steps: 'front' | 'left' | 'right'; room: number; look: Look; rail: number }
/** A deck in front of the door on posts, with a railing, steps and a little roof. The frame stands on the wall at floor height with z outwards. */
function porch(k: Kit, f: Matrix4, { x, w, d, cover, door, steps, room, look, rail }: Porch) {
  const x0 = x - w / 2, x1 = x + w / 2, y = -0.06, wide = 1.05;
  for (let n = 0, m = Math.round(d / 0.16); n < m; n++) k.box('timber', f, x0, x1, y - 0.04, y, 0.05 + ((d - 0.05) * n) / m, 0.05 + ((d - 0.05) * (n + 1)) / m - 0.012, dim(GREY, 0.9 + k.random() * 0.2), 'y');
  k.box('timber', f, x0 + 0.02, x1 - 0.02, y - 0.24, y - 0.04, d - 0.08, d - 0.02, dim(WOOD, 0.9)); for (const e of [x0 + 0.02, x1 - 0.08]) k.box('timber', f, e, e + 0.06, y - 0.24, y - 0.04, 0.05, d - 0.08, dim(WOOD, 0.9));
  const posts = Array.from({ length: Math.max(2, Math.round(w / 1.9) + 1) }, (_, n) => x0 + 0.07 + ((w - 0.14) * n) / (Math.max(2, Math.round(w / 1.9) + 1) - 1)), high = 2.25;
  for (const p of posts) { const low = k.ground(f, p, d - 0.1); if (low < y - 0.1) { k.box('timber', f, p - 0.07, p + 0.07, low - 0.3, y - 0.2, d - 0.15, d - 0.01, dim(WOOD, 0.8), 'yY'); k.box('masonry', f, p - 0.14, p + 0.14, low - 0.3, low + 0.1, d - 0.22, d + 0.06, look.stone, 'y'); } }
  const gap = steps === 'front' ? [Math.max(x0, Math.min(x1 - wide, door - wide / 2)), 0] : [0, 0], g0 = gap[0]!, g1 = g0 + wide, z = d - 0.08;
  for (const p of posts) if (cover !== 'none' ? !(steps === 'front' && p > g0 + 0.1 && p < g1 - 0.1) : true) { const open = cover === 'none'; k.box('painted-wood', f, p - 0.05, p + 0.05, y, open ? 1.02 : high, z - 0.05, z + 0.05, rail, 'y'); if (!open) for (const e of [-1, 1]) if (p + e * 0.4 > x0 && p + e * 0.4 < x1) k.beam('painted-wood', f, [p, high - 0.45, z], [p + e * 0.4, high - 0.04, z], 0.05, 0.07, rail); }
  if (steps === 'front') { railing(k, f, x0 + 0.05, z, g0, z, rail); railing(k, f, g1, z, x1 - 0.05, z, rail); if (g0 > x0 + 0.3 && g1 < x1 - 0.3) for (const e of [g0, g1]) k.box('painted-wood', f, e - 0.045, e + 0.045, y, 1.02, z - 0.045, z + 0.045, rail, 'y'); stairs(k, at(f, (g0 + g1) / 2, y, d), wide, room, rail); }
  else { railing(k, f, x0 + 0.05, z, x1 - 0.05, z, rail); const s = Math.min(wide, d - 0.12), way = steps === 'left' ? -1 : 1; stairs(k, at(f, steps === 'left' ? x0 : x1, y, d - s / 2 - 0.03, (way * Math.PI) / 2), s, room, rail); }
  if (steps !== 'left') railing(k, f, x0 + 0.05, 0.05, x0 + 0.05, z, rail); if (steps !== 'right') railing(k, f, x1 - 0.05, 0.05, x1 - 0.05, z, rail);
  if (cover === 'shed') {
    k.box('painted-wood', f, x0 - 0.05, x1 + 0.05, high - 0.02, high + 0.14, z - 0.06, z + 0.06, rail);
    const tilt = 0.24, D = (d + 0.22) / Math.cos(tilt), top = high + 0.2 + d * Math.tan(tilt), half = w / 2 + 0.16, r = f.clone().multiply(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, Math.sin(tilt), -Math.cos(tilt)), new Vector3(0, Math.cos(tilt), Math.sin(tilt))).setPosition(x, top, 0));
    k.box(look.metal ? 'sheet' : 'roof', r, -half, half, -D, 0, 0, 0.07, look.roof, 'z'); k.box('painted-wood', r, -half, half, -D, 0, -0.05, 0, rail, 'Z'); k.box('painted-wood', r, -half - 0.03, half + 0.03, -D - 0.03, -D, -0.08, 0.075, look.trim); for (const e of [-half - 0.03, half]) k.box('painted-wood', r, e, e + 0.03, -D, 0, -0.08, 0.075, look.trim, 'yY');
    if (look.snow) { const p = k.random() * 9; blanket(k, at(f, x, 0, 0), half, 0, D + 0.02, tilt, top + 0.075, look.snow * 0.7, [0, 1, 1, p], (_x, _s, thin) => smooth(-0.3, 0.05, 0.75 + thin)); }
  } else if (cover === 'gable') { k.box('painted-wood', f, x0, x1, high - 0.02, high + 0.12, z - 0.05, z + 0.05, rail); roof(k, at(f, x, 0, d / 2 + 0.06, OUT), { w: d + 0.12, d: w, h: high + 0.1, rise: w * 0.32, look, eave: 0.12, over: 0.1, gutter: false, snow: look.snow * 0.8, joined: 'left' }); k.quad('painted-wood', at(f, x, 0, z + 0.03), [[-w / 2, high + 0.1, 0], [w / 2, high + 0.1, 0], [0.01, high + 0.1 + w * 0.31, 0], [-0.01, high + 0.1 + w * 0.31, 0]], look.colour); }
}

/** A chimney of brick with a wider crown and a cap on feet, or a steel pipe. Returns the top. */
function chimney(k: Kit, f: Matrix4, x: number, z: number, low: number, top: number, brick: boolean): Point {
  if (!brick) { k.tube('plain', f, x, z, [[0.2, low], [0.19, low + 0.35], [0.11, low + 0.5]], 0x5a5f61); k.tube('plain', f, x, z, [[0.1, low + 0.3], [0.1, top - 0.1]], 0x4b5052); k.tube('plain', f, x, z, [[0.17, top], [0.2, top + 0.03], [0.02, top + 0.16]], 0x3a3f41); k.tube('plain', f, x, z, [[0.02, top - 0.02], [0.17, top]], 0x2a2d2f); return [x, top + 0.1, z]; }
  const s = 0.29, b = 0x7a4a3c, c = 0.36; k.box('masonry', f, x - s, x + s, low, top - 0.25, z - s, z + s, b, 'yY'); k.box('masonry', f, x - c, x + c, top - 0.25, top - 0.1, z - c, z + c, dim(b, 0.92)); k.box('masonry', f, x - s, x + s, top - 0.1, top, z - s, z + s, b, 'y');
  k.box('plain', f, x - 0.2, x + 0.2, top, top + 0.012, z - 0.2, z + 0.2, 0x141414, 'y'); for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) k.box('plain', f, x + p * 0.24 - 0.03, x + p * 0.24 + 0.03, top, top + 0.2, z + q * 0.24 - 0.03, z + q * 0.24 + 0.03, IRON, 'yY');
  k.box('plain', f, x - 0.36, x + 0.36, top + 0.2, top + 0.25, z - 0.36, z + 0.36, 0x6d6c68); const h = 0.33, y = top + 0.25; k.rings('painted-wood', f, [[0, h], [0.07, h * 0.94], [0.12, h * 0.72], [0.13, 0.01]].map(([up, r]) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([p, q]): Point => [x + p! * r!, y + up!, z + q! * r!])), SNOW);
  k.box('plain', f, x - s - 0.03, x + s + 0.03, low, low + 0.34, z - s - 0.03, z + s + 0.03, 0x4b5052, 'yY'); return [x, top + 0.3, z];
}

export interface Plan {
  /** Along the ridge, across it, and to the eaves; `rise` is from there to the ridge. */ w: number; d: number; h: number; rise: number;
  colour: number; trim?: number; roof?: number; stone?: number; door?: number; metal?: boolean; panes?: 0 | 1 | 2 | 3;
  /** The front is a gable. */ gable?: boolean;
  /** Metres that the middle lies towards the front. */ off?: number;
  porch: 'stoop' | 'veranda' | 'entry' | 'step'; /** Room in front of the wall and beside the middle, in metres. */ room: number; side: number;
  dormer?: 'small' | 'pair' | 'gable' | 'three'; wing?: { w: number; d: number; h: number; side: 1 | -1 };
  brick?: boolean; chimneys?: 1 | 2; mirrored?: boolean; snow?: number; lit?: number;
}

/** A wooden house with its front towards +z and its floor at the height of 0. Returns the tops of the chimneys that smoke. */
function house(k: Kit, p: Plan): Point[] {
  const m = p.mirrored ? -1 : 1, look: Look = { colour: p.colour, trim: p.trim ?? TRIM, roof: p.roof ?? 0x4b4d4e, stone: p.stone ?? 0x6c6a66, panes: p.panes ?? 1, lit: p.lit ?? (k.random() < 0.6 ? 0.17 : 0), snow: p.snow ?? 0.25 + k.random() * 0.13, metal: !!p.metal };
  const { w, d, h, rise, gable = false, off = 0, wing } = p, wide = gable ? d : w, out = (gable ? w : d) / 2, mid = wing ? (-wing.side * m * wing.w) / 2 : 0, f = at(new Matrix4(), mid, 0, off, gable ? OUT : 0), face = at(new Matrix4(), mid, 0, off + out), holes: Hole[] = [], front: Side = gable ? 'right' : 'front', upper = h > 4;
  k.stand(k.ground(face, 0, 0));
  const ww = 0.9 + k.random() * 0.16, wh = 1.15 + k.random() * 0.15, sill = 0.92, entry = p.porch === 'entry', entryW = 2.1, door = m * (gable ? -wide * 0.2 : -wide * (wide > 9 ? 0.02 : 0.16)), away = entry ? entryW / 2 + 0.2 : p.porch === 'stoop' ? 1.05 : 0.6;
  const row = (wall: Side, long: number, v: number, free: (u: number) => boolean, apart = 2) => { const n = Math.max(1, Math.round((long - 0.6) / apart)); for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * (long - 0.3); if (free(u)) holes.push({ wall, u, v, w: ww, h: wh }); } };
  if (!entry) holes.push({ wall: front, u: door, v: 0.02, w: 0.92, h: 2.02, kind: 'door', colour: p.door });
  // Beside the door the windows fill what is left of the wall, in even steps.
  for (const [a, b] of [[-wide / 2 + 0.2, door - away], [door + away, wide / 2 - 0.2]] as const) { const n = Math.floor((b - a) / (ww + 0.75)); for (let i = 0; i < n; i++) holes.push({ wall: front, u: a + ((b - a) * (i + 0.5)) / n, v: sill, w: ww, h: wh }); }
  const ends: Side[] = gable ? ['front', 'back'] : ['left', 'right'], back: Side = gable ? 'left' : 'back', wingSide = wing ? (wing.side * m > 0 ? 'right' : 'left') : '';
  for (const e of ends) if (e !== wingSide) row(e, gable ? w : d, sill, () => true, gable ? 2.2 : 2.6);
  row(back, wide, sill, () => true, 2.3);
  if (upper) { row(front, wide, h - wh - 0.5, () => true, wide > 12 ? 2.3 : 2.1); for (const e of ends) row(e, gable ? w : d, h - wh - 0.5, () => true, 2.6); row(back, wide, h - wh - 0.5, () => true, 2.3); }
  // Windows and a small vent high in the gables.
  for (const e of ['left', 'right'] as const) if (rise > 1.9) { const pair = d > 7 && rise > 3; for (const u of pair ? [-0.75, 0.75] : [0]) holes.push({ wall: e, u, v: h + (e === wingSide ? 0.5 : 0.25), w: pair ? 0.8 : 0.86, h: 1.12 }); if (rise > 2.7) holes.push({ wall: e, u: 0, v: h + rise - 0.95, w: 0.34, h: 0.34, kind: 'louvre' }); }
  const cx = m * w * (p.chimneys === 2 ? 0.3 : gable ? -0.1 : 0.18), cz = -0.45, tops: Point[] = [], slid = k.random() < 0.75 ? (k.random() < 0.6 ? 1 : -1) : 0, stacks: [number, number][] = p.chimneys === 2 ? [[cx, cz], [-cx, cz]] : [[cx, cz]], tilt = Math.atan2(rise, d / 2);
  const r = volume(k, f, { w, d, h, rise, look, holes, slid, warm: stacks.map(([x, z]) => [x, z / Math.cos(tilt)] as const) });
  for (const [x, z] of stacks) { const t = chimney(k, f, x, z, r.top - Math.abs(z) * Math.tan(tilt) - 0.4, r.top + 0.55, p.brick !== false), v = new Vector3(...t).applyMatrix4(f); tops.push([v.x, v.y, v.z]); }
  // A vent of the drain, near the ridge at the back.
  { const x = -cx * 1.2, z = 0.7; k.tube('plain', f, x, -z, [[0.055, r.top - z * Math.tan(tilt) - 0.3], [0.055, r.top - z * Math.tan(tilt) + 0.42]], 0x3c4143, 6); }
  if (wing) {
    const s = wing.side * m, g = at(f, s * (w / 2 + wing.w / 2), 0, -(d - wing.d) / 2 + 0.25), wingLook = { ...look, snow: look.snow * 0.9 };
    volume(k, g, { w: wing.w, d: wing.d, h: wing.h, rise: Math.min(rise * 0.62, h + rise * 0.55 - wing.h), look: wingLook, leave: [s > 0 ? 'left' : 'right'], joined: s > 0 ? 'left' : 'right', over: 0.22, eave: 0.26, holes: [{ wall: 'front', u: 0, v: sill, w: ww, h: Math.min(wh, wing.h - sill - 0.25) }, { wall: s > 0 ? 'right' : 'left', u: 0, v: sill, w: ww * 0.85, h: Math.min(wh, wing.h - sill - 0.25) }] });
  }
  if (p.dormer && !gable) {
    // A dormer is a little house that grows out of the slope; a gable stands on the front wall itself.
    const big = p.dormer === 'gable', D = big ? Math.min(3.4, w * 0.36) : 1.65, z = big ? d / 2 + 0.02 : d / 2 - 0.55, y = h + (d / 2 - z) * Math.tan(tilt), H = big ? h + 0.75 : y + 1.0, R = D * (big ? 0.5 : 0.42), far = Math.min(d / 2 - 0.2, (H + R - h) / Math.tan(tilt)), long = z - (d / 2 - far) + 0.15;
    for (const x of { small: [m * w * -0.02], pair: [-w * 0.24, w * 0.24], gable: [m * w * 0.02], three: [-w * 0.33, 0, w * 0.33] }[p.dormer]) volume(k, at(f, x, 0, z - long / 2, OUT), { w: long, d: D, h: H, rise: R, look: { ...look, snow: look.snow * 0.85 }, base: false, foot: big ? h - 0.1 : y - 0.25, leave: ['left'], joined: 'left', eave: 0.16, over: 0.16, gutter: false, holes: [{ wall: 'right', u: 0, v: big ? h + 0.3 : y + 0.2, w: big ? 1.05 : 0.85, h: big ? 1.2 : 0.95 }] });
  }
  const room = p.room - off - out, left = p.side + door + mid, right = p.side - door - mid, rail = k.random() < 0.7 ? look.trim : 0x8d8069, sideways = (from: number) => (right - from > left - from ? 'right' : 'left') as 'left' | 'right';
  const drop = -k.ground(face, door, 1.6), needs = Math.ceil(drop / 0.17) * 0.27, plan = (x: number, w: number, d: number, cover: Porch['cover'], g = face) => { const straight = room - d >= needs * 0.92, steps = straight ? 'front' as const : sideways(w / 2), rest = steps === 'left' ? p.side + x + mid - w / 2 : p.side - x - mid - w / 2; porch(k, g, { x, w, d, cover, door, steps, room: straight ? room - d : rest - 0.05, look, rail }); };
  if (p.porch === 'veranda') plan(0, gable ? wide * 0.74 : wide, Math.min(1.7, room - 0.5), 'shed'); // Below a gable it stays between the slopes of the roof.
  else if (p.porch === 'stoop') plan(door, 1.9, 1.35, 'gable');
  else if (p.porch === 'step') plan(door, 1.6, 1.1, 'none');
  else {
    const D = 1.7; volume(k, at(face, door, 0, D / 2, OUT), { w: D, d: entryW, h: 2.3, rise: 0.95, look, leave: ['left'], joined: 'left', eave: 0.18, over: 0.2, gutter: false, holes: [{ wall: 'right', u: 0, v: 0.02, w: 0.92, h: 2.02, kind: 'door', colour: p.door }, { wall: 'front', u: 0, v: 1, w: 0.6, h: 0.9 }, { wall: 'back', u: 0, v: 1, w: 0.6, h: 0.9 }] });
    const g = at(face, door, 0, D), d2 = 1, straight = room - D - d2 >= needs * 0.92, steps = straight ? 'front' as const : sideways(0.8); porch(k, g, { x: 0, w: 1.6, d: d2, cover: 'none', door: 0, steps, room: straight ? room - D - d2 : (steps === 'left' ? left : right) - 0.85, look, rail });
  }
  if (k.random() < 0.6) { // A lamp beside the door.
    const x = door + m * 0.75, y = 2.05, z = entry ? 1.7 : 0; k.box('plain', face, x - 0.05, x + 0.05, y, y + 0.05, z, z + 0.14, IRON, 'z'); k.box('glass', face, x - 0.05, x + 0.05, y - 0.13, y, z + 0.04, z + 0.14, look.lit ? WARM : 0x6f7270); }
  if (d <= 7 && !(gable && p.porch === 'veranda') && k.random() < 0.4) { // A dish for television, high on a gable.
    const e = gable ? 1 : wing ? -wing.side * m : m, g = at(at(f, e * w / 2, h + 0.15, 0, e * Math.PI / 2), d / 2 - 1.15, 0, 0), q = g.clone().multiply(new Matrix4().makeRotationX(Math.PI / 2 - 0.45).setPosition(0, 0.1, 0.3));
    k.beam('plain', g, [0, 0, 0], [0, 0.05, 0.25], 0.04, 0.04, IRON); k.tube('plain', q, 0, 0, [[0.01, 0], [0.24, 0.03], [0.36, 0.09]], 0x8f9493, 12); k.tube('plain', q, 0, 0, [[0.36, 0.09], [0.24, 0.035], [0.01, 0.005]], 0xb9bcb9, 12);
  }
  return tops;
}

/** A white church: a nave with tall windows, and a tower with louvres and a spire at the front. */
function church(k: Kit): Point[] {
  const look: Look = { colour: 0xdcd9ce, trim: 0xe4e2d9, roof: 0x2f3235, stone: 0x5f5e5b, panes: 2, lit: 0.12, snow: 0.17, metal: false }, o = new Matrix4(), f = at(o, 0, 0, -2.6, OUT), holes: Hole[] = [];
  k.stand(k.ground(o, 0, 7.6)); for (const wall of ['front', 'back'] as const) for (const u of [-3.6, -1.2, 1.2, 3.6]) holes.push({ wall, u, v: 1.1, w: 0.95, h: 2.35, arch: true });
  for (const u of [-1.7, 1.7]) holes.push({ wall: 'left', u, v: 1.1, w: 0.95, h: 2.35, arch: true }); holes.push({ wall: 'left', u: 0, v: 4.7, w: 0.8, h: 0.8, arch: true });
  for (const u of [-2.45, 2.45]) holes.push({ wall: 'right', u, v: 1.2, w: 0.62, h: 2, arch: true });
  volume(k, f, { w: 10.8, d: 6.4, h: 4.2, rise: 3.7, look, holes, slid: 1 });
  // The tower, square, in two steps.
  const T = 3.3, z = 4.35 + 0.02, h = 8.9, up = at(o, 0, 0, z), q = T / 2, sides: [Side, number][] = [['front', 0], ['right', Math.PI / 2], ['left', OUT], ['back', Math.PI]];
  for (const [side, turn] of sides) {
    const g = at(up, Math.sin(turn) * q, 0, Math.cos(turn) * q, turn), here: Hole[] = [{ wall: side, u: 0, v: 6.35, w: 1.05, h: 1.75, kind: 'louvre', arch: true }];
    if (side === 'front') here.push({ wall: side, u: 0, v: 0.02, w: 1.5, h: 2.75, kind: 'door', arch: true, colour: 0x6b2a20 }); if (side !== 'back') here.push({ wall: side, u: 0, v: side === 'front' ? 3.65 : 2.4, w: 0.8, h: 1.7, arch: true });
    wall(k, g, q, () => h, here, look); k.box('painted-wood', g, -q - 0.06, q + 0.06, 5.62, 5.76, 0, 0.09, look.trim, 'z'); k.box('painted-wood', g, -q - 0.1, q + 0.1, 5.76, 5.8, 0, 0.14, SNOW, 'zy');
    for (const e of [-1, 1]) k.box('painted-wood', g, e < 0 ? -q - 0.03 : q - 0.15, e < 0 ? -q + 0.15 : q + 0.03, 0, h, 0, 0.03, look.trim, 'z');
    k.box('painted-wood', g, -q - 0.14, q + 0.14, h - 0.22, h, 0, 0.14, look.trim, 'z'); k.box('painted-wood', g, -q - 0.06, q + 0.06, h - 0.42, h - 0.22, 0, 0.06, look.trim, 'z'); if (side !== 'back') k.box('painted-wood', g, -q - 0.04, q + 0.04, -0.05, 0.16, 0, 0.045, look.trim, 'z');
    const n = 5; if (side !== 'back') k.whole('masonry', () => { for (let i = 0; i < n; i++) { const a = -q + 0.04 + ((T - 0.08) * i) / n, b = a + (T - 0.08) / n; k.quad('masonry', g, [[a, Math.min(-0.1, k.ground(g, a, 0)) - 0.35, -0.04], [b, Math.min(-0.1, k.ground(g, b, 0)) - 0.35, -0.04], [b, 0.02, -0.04], [a, 0.02, -0.04]], look.stone); } });
  }
  // The spire: a flared foot on the square that turns into eight sides.
  const E = q + 0.3, on = (r: number, y: number): Point[] => Array.from({ length: 8 }, (_, n) => { const a = Math.PI / 8 - (n * Math.PI) / 4; return [Math.sin(-a + Math.PI / 2) * r, y, Math.cos(-a + Math.PI / 2) * r]; }), square = (e: number, y: number): Point[] => on(1, y).map(([x, , s]) => [Math.sign(x) * (Math.abs(x) > Math.abs(s) ? e : e * 0.82), y, Math.sign(s) * (Math.abs(s) > Math.abs(x) ? e : e * 0.82)]);
  k.rings('roof', up, [square(E, h + 0.08), square(q * 0.93, h + 0.75), on(q * 0.72, h + 1.9), on(0.05, h + 7.2)], look.roof); k.box('painted-wood', up, -E, E, h, h + 0.08, -E, E, look.trim, '');
  for (const [, turn] of sides) { const g = at(up, 0, 0, 0, turn); k.sheet(g, 4, 9, (i, j, p) => { const t = [0, 0.12, 0.42, 0.62][i]!, x = 1 - (j / 8) * 2, e = E - (E - q * 0.93) * t, thick = [0.0, 0.1, 0.07 + 0.03 * Math.sin(j * 2 + turn), -0.03][i]! * round(1 - Math.abs(x), 0.25); p.set(x * e * 0.97, h + 0.08 + 0.67 * t + thick, e - 0.01 + (i ? 0 : 0.03)); }, () => 1, () => true); }
  k.tube('plain', up, 0, 0, [[0.05, h + 7.1], [0.05, h + 7.35], [0.16, h + 7.5], [0.16, h + 7.6], [0.03, h + 7.74], [0.03, h + 7.8]], 0x8c7a45); k.box('plain', up, -0.045, 0.045, h + 7.7, h + 9, -0.045, 0.045, IRON); k.box('plain', up, -0.34, 0.34, h + 8.45, h + 8.54, -0.04, 0.04, IRON);
  const face = at(up, 0, 0, q); porch(k, face, { x: 0, w: 2.4, d: 1.5, cover: 'none', door: 0, steps: 'right', room: 3.1, look, rail: look.trim });
  chimney(k, f, -3.9, -1, 6.7, 8.6, true); return [];
}

/** A shed for a boat, with tall doors at the front and rails down to the shore. */
function boathouse(k: Kit, colour: number, mirrored: boolean): Point[] {
  const look: Look = { colour, trim: colour === 0x7c231c ? TRIM : 0x8a7f6c, roof: 0x3d4143, stone: 0x5c5a57, panes: 1, lit: 0, snow: 0.18, metal: true }, o = new Matrix4(), f = at(o, 0, 0, -0.2, OUT), m = mirrored ? -1 : 1;
  k.stand(k.ground(o, 0, 4)); volume(k, f, { w: 7.6, d: 4.9, h: 2.75, rise: 2.1, look, over: 0.25, eave: 0.24, gutter: false, slid: m, holes: [{ wall: 'right', u: 0, v: 0.02, w: 2.9, h: 2.45, kind: 'gate', colour: dim(colour, 0.62) }, { wall: 'right', u: 0, v: 3.15, w: 0.8, h: 0.75 }, { wall: m > 0 ? 'front' : 'back', u: 1.5, v: 1, w: 0.9, h: 0.9 }, { wall: m > 0 ? 'back' : 'front', u: -1, v: 1, w: 0.9, h: 0.9 }, { wall: 'left', u: 0, v: 1, w: 0.9, h: 0.9 }] });
  k.beam('timber', o, [0, 4.55, 3.4], [0, 4.55, 4.45], 0.14, 0.18, WOOD); k.tube('plain', at(o, 0, 0, 0), 0, 4.35, [[0.02, 4.3], [0.09, 4.33], [0.09, 4.42], [0.02, 4.45]], IRON); // A beam to lift with.
  const g = (z: number) => k.ground(o, 0, z) + 0.1; for (const x of [-0.75, 0.75]) for (let z = 3.65; z < 7.2; z += 0.9) k.beam('timber', o, [x, z < 4 ? -0.02 : Math.min(g(z), -0.02), z], [x, Math.min(g(Math.min(7.25, z + 0.9)), -0.02), Math.min(7.25, z + 0.9)], 0.15, 0.17, dim(WOOD, 0.85)); for (let z = 4.2; z < 7.2; z += 0.75) k.beam('timber', o, [-1.15, Math.min(g(z), -0.02) - 0.13, z], [1.15, Math.min(g(z), -0.02) - 0.13, z], 0.17, 0.12, dim(GREY, 0.85));
  return [];
}

const RED = 0x7c231c, BLUE = 0x2f5670, OCHRE = 0xa87630, GREEN = 0x37543f, WHITE = 0xd6d4c8, RUSTY = 0x5b2c25;
/** The forms of each kind of house in the harbour, taken in turn. `room` and `side` are what `SIZES` leaves. */
const KINDS = {
  'house-red': [
    { w: 7.8, d: 6, h: 2.75, rise: 3, off: -0.6, colour: RED, porch: 'stoop', dormer: 'pair', room: 5.4, side: 4.9 },
    { w: 6.9, d: 5.8, h: 2.8, rise: 3.2, off: -0.95, colour: 0x86281f, gable: true, porch: 'veranda', room: 5.4, side: 4.9, panes: 2, stone: 0x86847d, door: 0x2d5b46 },
    { w: 6, d: 5.8, h: 2.8, rise: 2.7, off: -0.8, colour: 0x74201a, porch: 'entry', wing: { w: 2.5, d: 4, h: 2.35, side: 1 }, room: 5.4, side: 4.9, metal: true, roof: 0x4a4e50 },
  ],
  'house-blue': [
    { w: 8, d: 5.6, h: 2.8, rise: 2.7, off: -0.8, colour: BLUE, porch: 'step', dormer: 'gable', room: 5.1, side: 4.9, stone: 0x86847d, door: 0x7a2a20 },
    { w: 6.6, d: 5.4, h: 2.7, rise: 2.9, off: -0.7, colour: 0x3b6a80, gable: true, porch: 'stoop', room: 5.1, side: 4.9, metal: true, roof: RUSTY, brick: false },
    { w: 6, d: 5.4, h: 2.75, rise: 2.5, off: -0.8, colour: 0x2b4a66, porch: 'veranda', wing: { w: 2.4, d: 3.8, h: 2.3, side: -1 }, room: 5.1, side: 4.9, panes: 3 },
  ],
  'house-yellow': [
    { w: 7.6, d: 6, h: 3, rise: 3.2, off: -1.3, colour: OCHRE, gable: true, porch: 'stoop', room: 4.9, side: 5.2, door: 0x33413a },
    { w: 8.2, d: 6, h: 3, rise: 2.8, off: -0.9, colour: 0xb1832f, porch: 'entry', dormer: 'small', room: 4.9, side: 5.2, panes: 2, stone: 0x86847d, door: 0x6b2a20 },
    { w: 6.4, d: 5.8, h: 2.9, rise: 2.9, off: -1, colour: 0x9c6a2c, porch: 'stoop', wing: { w: 2.5, d: 4, h: 2.4, side: 1 }, room: 4.9, side: 5.2, metal: true, roof: 0x42484a },
  ],
  'house-green': [
    { w: 6.8, d: 6.2, h: 2.8, rise: 3.1, off: -0.6, colour: GREEN, gable: true, porch: 'veranda', room: 8.1, side: 4.9, door: 0x7a2a20, panes: 1 },
    { w: 8, d: 6, h: 2.85, rise: 2.8, off: -0.8, colour: 0x4b6650, porch: 'veranda', dormer: 'gable', room: 8.1, side: 4.9, metal: true, roof: RUSTY, stone: 0x86847d },
  ],
  'house-large': [
    { w: 15.4, d: 7.6, h: 5.2, rise: 3.5, off: -1.4, colour: 0x8a3a22, porch: 'entry', dormer: 'gable', chimneys: 2, room: 9.4, side: 9, panes: 2, stone: 0x86847d },
    { w: 15.4, d: 7.6, h: 5.2, rise: 3.5, off: -1.4, colour: RED, porch: 'stoop', dormer: 'three', chimneys: 2, room: 9.4, side: 9, panes: 1 },
  ],
  farmhouse: [
    { w: 10.4, d: 7, h: 4.7, rise: 3, off: -1, colour: WHITE, trim: 0x9ea39c, porch: 'stoop', chimneys: 2, room: 7.2, side: 6.1, door: 0x2d4b3d, panes: 2 },
    { w: 10.4, d: 7, h: 4.6, rise: 2.8, off: -1, colour: WHITE, trim: 0x4b5a55, porch: 'veranda', dormer: 'gable', room: 7.2, side: 6.1, door: 0x6b2a20, metal: true, roof: 0x44494b },
  ],
  cabin: [
    { w: 7.4, d: 5.2, h: 2.5, rise: 2.6, off: -0.6, colour: RED, gable: true, porch: 'veranda', room: 7.3, side: 3.4, brick: false, stone: 0x86847d },
    { w: 7, d: 5.2, h: 2.5, rise: 2.3, off: -0.9, colour: 0x4a3b2c, trim: 0x9c8f78, gable: true, porch: 'stoop', room: 7.3, side: 3.4, metal: true, roof: 0x4a4e50 },
    { w: 7.2, d: 5, h: 2.5, rise: 2.7, off: -0.6, colour: 0x86281f, gable: true, porch: 'veranda', room: 7.3, side: 3.4, panes: 3, door: 0x2f5670 },
  ],
  hut: [
    { w: 4.3, d: 3.3, h: 2.3, rise: 1.6, off: -0.55, colour: 0x4a3b2c, trim: 0x8a7f6c, porch: 'step', room: 3.3, side: 2.8, brick: false, metal: true, roof: 0x4a4e50 },
    { w: 4.3, d: 3.3, h: 2.3, rise: 1.7, off: -0.55, colour: RED, porch: 'step', room: 3.3, side: 2.8, brick: false },
  ],
  church: [], boathouse: [],
} as const satisfies Record<string, readonly Plan[]>;
export type Kind = keyof typeof KINDS;
/** Whether this thing of the harbour is built here. */
export const isHouse = (thing: string): thing is Kind => thing in KINDS;

/** A house on the land: a kind of the harbour or a plan of its own, its middle, where its front looks (0 is +z), and its number. */
export interface Plot { what: Kind | Plan; x: number; z: number; turn: number; n: number }

/** Builds one house and returns the tops of its chimneys in the world. */
function raise(k: Kit, { what, x, z, turn, n }: Plot, height: (x: number, z: number) => number) {
  const kind = typeof what === 'string' ? what : null, plans: readonly Plan[] = kind ? KINDS[kind] : [what as Plan], plan = plans[n % Math.max(1, plans.length)], home = new Matrix4().makeRotationY(turn).setPosition(x, 0, z);
  const [a, b] = plan ? [plan.gable ? plan.d / 2 : plan.w / 2, (plan.gable ? plan.w : plan.d) / 2] : kind === 'church' ? [3.3, 8] : [2.6, 4], floor = height(x, z), p = new Vector3(); let most = -99;
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { p.set(i * a, 0, j * b + (plan?.off ?? 0)).applyMatrix4(home); most = Math.max(most, height(p.x, p.z)); }
  // High enough that no corner is in the ground, but on a steep place the hill may touch the back wall.
  home.elements[13] = kind === 'boathouse' ? Math.min(most, floor + 0.3) + 0.12 : Math.min(most + 0.4, floor + (kind === 'church' ? 0.55 : 1)); k.start(home, n * 5 + Math.round(Math.abs(x * 3 + z)) % 97);
  const tops = kind === 'church' ? church(k) : kind === 'boathouse' ? boathouse(k, n % 3 === 1 ? 0x4a3b2c : RED, n % 2 === 1) : house(k, plans.length > 1 && n >= plans.length ? { ...plan!, mirrored: Math.floor(n / plans.length) % 2 === 1 } : plan!);
  return tops.map((t) => new Vector3(...t).applyMatrix4(home));
}

const skins = new Map<Texture, Record<Skin, Material>>();
/** The materials, shared by all houses. */
function materials(noise: Texture) {
  let all = skins.get(noise); if (all) return all;
  const plain = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.82 }), glass = new MeshStandardNodeMaterial({ roughness: 0.07 });
  // Only a window with light in it is painted this warm, so the paint itself says how much it glows.
  const c = attribute<'vec3'>('color', 'vec3'), lit = c.r.sub(0.5).max(0).mul(2); glass.colorNode = vec3(c.mul(lit.mul(0.7).oneMinus())); glass.emissiveNode = vec3(c.mul(lit).mul(0.42));
  // Old paint has gone chalky. With more shine a low sun turns the whole roof the colour of straw.
  const sheet = weathered(noise, 'roof', { age: 0.65, snow: 0, sheet: true }); sheet.roughnessNode = max(sheet.roughnessNode as Node<'float'>, 0.86);
  all = { 'painted-wood': weathered(noise, 'painted-wood', { age: 0.45, snow: 0 }), timber: weathered(noise, 'timber', { age: 0.55, snow: 0.35 }), masonry: weathered(noise, 'masonry', { age: 0.5, snow: 0.2 }), roof: weathered(noise, 'roof', { age: 0.5, snow: 0.15, wetness: 0.12, frost: 0.18 }), sheet, plain, glass }; skins.set(noise, all); return all;
}

/** All houses of a course. Those within 60 metres of each other are one thing to draw. */
export function settlement(noise: Texture, plots: readonly Plot[], height: (x: number, z: number) => number): { root: Group; smoke: Vector3[] } {
  const root = new Group(), smoke: Vector3[] = [], near: { x: number; z: number; list: Plot[] }[] = [], look = materials(noise);
  for (const p of plots) { const c = near.find((c) => Math.hypot(c.x - p.x, c.z - p.z) < 60); if (c) c.list.push(p); else near.push({ x: p.x, z: p.z, list: [p] }); }
  const k = new Kit(height); for (const { list } of near) {
    for (const p of list) { smoke.push(...raise(k, p, height)); k.finish(); }
    for (const [skin, g] of k.shapes()) { const o = new Mesh(g, look[skin]); o.receiveShadow = true; o.castShadow = skin !== 'glass'; root.add(o); }
  }
  return { root, smoke };
}
/** One house on its own and level ground, for the tests: its corners in the world, and how many triangles it has. */
export function measured(what: Kind | Plan, n: number, height: (x: number, z: number) => number = () => 0) { const k = new Kit(height); raise(k, { what, x: 0, z: 0, turn: 0, n }, height); k.finish(); const shapes = k.shapes(), corners = shapes.flatMap(([, g]) => { const a = g.attributes.position!; return Array.from({ length: a.count }, (_, i) => new Vector3().fromBufferAttribute(a, i)); }); return { corners, triangles: shapes.reduce((sum, [, g]) => sum + g.index!.count / 3, 0) }; }
/** A board and a slanting rail as the kit marks them, to hold against `rooted`. */
export function marked() { const k = new Kit(() => 0), f = at(new Matrix4(), 1, 2, 3, 0.7); k.start(new Matrix4(), 0); k.box('painted-wood', f, 0, 2, 0, 0.2, 0, 0.03, 0xffffff); k.beam('painted-wood', f, [0, 0, 1], [1, 1.4, 3], 0.05, 0.09, 0xffffff); k.finish(); return k.shapes()[0]![1]; }
