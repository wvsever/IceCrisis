/** The shape of a drawn floe. It is the floe of the rules: nothing of it lies outside its outline, and its top is worn back no more than a paw is wide. */
import { BufferAttribute, BufferGeometry } from 'three';
import { depth, TOP, type Floe } from '../sim/floes.ts';
import { ROUND } from './floe-surface.ts';

/** Chance from 0 to 1, the same for the same number. Without a sine, as one floe asks for thousands. */
const hash = (n: number) => { let v = n * 0.1031 + 0.137; v -= Math.floor(v); v *= v + 33.33; v *= v + v; return v - Math.floor(v); };
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Soft noise from 0 to 1 with a bump in each unit. */
const value = (x: number, z: number, s: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), at = (di: number, dj: number) => hash((i + di) * 1.731 + (j + dj) * 7.193 + s * 3.37); return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b; };
/** How high the snow lies above the ice of the rules, by its place in the world, so two halves of a floe still match. Paws sink in a little and never float. */
const drift = (x: number, z: number) => -0.01 + 0.1 * value(x * 0.31 + z * 0.12, z * 0.42 - x * 0.16, 1) * (0.4 + 0.6 * value(x * 0.11, z * 0.13, 2)) + 0.02 * value(x * 0.9, z * 1.1, 3);

/** One place on the rim: where the rules end (x, z), which way is out, metres from the first one, and how far it is worn back. `room` is how far the nearest corner is, `piece` which piece of ice broke off here, `whole` the way round. */
interface Rim { x: number; z: number; nx: number; nz: number; s: number; worn: number; room: number; piece: number; whole: number }
export function rimOf(f: Floe, step = 0.34): Rim[] {
  const c = f.shape, out: Rim[] = [], count = c.length / 2, off = f.id * 57.31;
  // Corners have been knocked off: each side ends a little before it meets the next.
  const blunt = Array.from({ length: count }, (_, n) => 0.22 + 0.2 * hash(f.id * 5.3 + n));
  let s = 0, piece = 0;
  for (let n = 0; n < count; n++) {
    const m = (n + 1) % count, ax = c[n * 2]!, az = c[n * 2 + 1]!, ex = c[m * 2]! - ax, ez = c[m * 2 + 1]! - az, l = Math.hypot(ex, ez) || 1, nx = ez / l, nz = -ex / l, a = Math.min(blunt[n]!, l * 0.3), b = l - Math.min(blunt[m]!, l * 0.3), steps = Math.max(1, Math.min(260, Math.round((b - a) / step)));
    for (let k = 0; k <= steps; k++) {
      // Not evenly spaced, or the breaks would be.
      const t = a + ((b - a) * (k + (k && k < steps ? (hash(off + n * 91 + k) - 0.5) * 0.75 : 0))) / steps, at = s + t;
      // The ice broke in pieces of one to several points wide. A new depth at every point would give a row of even ribs.
      if (k === 0 || hash(off + n * 53 + k * 2.9) < 0.42) piece = n * 37 + k * 1.7;
      // Long shallow bays, straight breaks between corners, and here and there a bite.
      const bite = hash(off + Math.floor(at / 1.7) * 3.1) < 0.4 ? smooth(0.5, 0.2, Math.abs(((at / 1.7) % 1) - 0.5)) * 0.075 : 0, worn = Math.min(0.16, 0.008 + 0.055 * value(at * 0.45, off, 4) + 0.05 * hash(off + piece) + bite);
      out.push({ x: ax + (ex / l) * t, z: az + (ez / l) * t, nx, nz, s: at, worn, room: Math.min(t, l - t), piece, whole: 0 });
    }
    s += l;
  }
  // At a corner the way out turns halfway.
  return out.map((r, k) => { const p = out[(k + out.length - 1) % out.length]!, q = out[(k + 1) % out.length]!, x = p.nx + r.nx + q.nx, z = p.nz + r.nz + q.nz, l = Math.hypot(x, z) || 1; return { ...r, nx: x / l, nz: z / l, whole: s }; });
}

/** Grows by itself; a list of numbers would be copied once more. */
class Build {
  at = new Float32Array(36000); normal = new Float32Array(36000); face = new Float32Array(48000); index = new Uint32Array(60000); points = 0; corners = 0;
  point(x: number, y: number, z: number, u: number, v: number, kind: number, thin: number) {
    const n = this.points++; if (n * 3 + 3 > this.at.length) { this.at = more(this.at); this.normal = more(this.normal); this.face = more(this.face); }
    this.at[n * 3] = x; this.at[n * 3 + 1] = y; this.at[n * 3 + 2] = z; this.face[n * 4] = u; this.face[n * 4 + 1] = v; this.face[n * 4 + 2] = kind; this.face[n * 4 + 3] = thin; return n;
  }
  triangle(a: number, b: number, c: number) { if (this.corners + 3 > this.index.length) { const i = new Uint32Array(this.index.length * 2); i.set(this.index); this.index = i; } this.index[this.corners++] = a; this.index[this.corners++] = b; this.index[this.corners++] = c; }
  /** The points of everything so far, and of lighter forms: `forms` are lists of corners into the same points, so a floe looks the same in the light whichever is drawn. */
  done(forms: readonly number[][]): BufferGeometry[] {
    const { at, points, corners, index } = this, normal = this.normal.fill(0, 0, points * 3);
    for (let n = 0; n < corners; n += 3) {
      const a = index[n]! * 3, b = index[n + 1]! * 3, c = index[n + 2]! * 3, ux = at[b]! - at[a]!, uy = at[b + 1]! - at[a + 1]!, uz = at[b + 2]! - at[a + 2]!, vx = at[c]! - at[a]!, vy = at[c + 1]! - at[a + 1]!, vz = at[c + 2]! - at[a + 2]!, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const k of [a, b, c]) { normal[k]! += x; normal[k + 1]! += y; normal[k + 2]! += z; }
    }
    for (let k = 0; k < points * 3; k += 3) { const l = Math.hypot(normal[k]!, normal[k + 1]!, normal[k + 2]!) || 1; normal[k]! /= l; normal[k + 1]! /= l; normal[k + 2]! /= l; }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at.slice(0, points * 3), 3)); g.setAttribute('normal', new BufferAttribute(normal.slice(0, points * 3), 3)); g.setAttribute('face', new BufferAttribute(this.face.slice(0, points * 4), 4));
    g.setIndex(new BufferAttribute(points > 65535 ? index.slice(0, corners) : new Uint16Array(index.subarray(0, corners)), 1)); this.points = this.corners = 0; g.computeBoundingSphere();
    return [g, ...forms.map((list) => { const o = new BufferGeometry(); for (const name of ['position', 'normal', 'face']) o.setAttribute(name, g.getAttribute(name)); o.setIndex(new BufferAttribute(points > 65535 ? new Uint32Array(list) : new Uint16Array(list), 1)); o.boundingSphere = g.boundingSphere!.clone(); return o; })];
  }
}
const more = (a: Float32Array) => { const b = new Float32Array(a.length * 2); b.set(a); return b; };
/** Used again for every floe, one after the other. */
const build = new Build();

/** Rings of points of the finest form. */
interface Ring { from: number; count: number }
/** A lighter form: every how many points of the rim it keeps, which rings of the top and of the side, and whether loose pieces lie on it (1 those of the ridges, 2 crumbs too). */
interface Lighter { every: number; top: readonly number[]; side: readonly number[]; loose: number }
const LIGHTER: readonly Lighter[] = [{ every: 2, top: [0, 2, 3, 4, 5, 6, 7, 8, 9], side: [0, 1, 3, 5, 6], loose: 2 }, { every: 4, top: [0, 3, 5, 7, 9], side: [0, 3, 6], loose: 1 }];
function lighter({ every, top, side }: Lighter, tops: readonly Ring[], middle: number, sides: readonly Ring[]): number[] {
  const out: number[] = [], many = Math.max(6, Math.round(tops[0]!.count / every));
  let last: number[] = [];
  for (const r of top) {
    const ring = tops[r]; if (!ring) continue; const n = Math.min(many, ring.count), now = Array.from({ length: n }, (_, i) => ring.from + Math.floor((i * ring.count) / n));
    for (let k = 0; k < last.length; k++) { const c = (k + 1) % last.length, i = Math.floor((k * n) / last.length), j = Math.floor(((k + 1) * n) / last.length) % n; out.push(last[k]!, now[i]!, last[c]!); if (i !== j) out.push(last[c]!, now[i]!, now[j]!); }
    last = now;
  }
  last.forEach((p, k) => out.push(p, middle, last[(k + 1) % last.length]!));
  // The same points as the rim of the top, and the first one again at the end.
  const n = sides[0]!.count - 1, at = Array.from({ length: many + 1 }, (_, i) => Math.floor((i * n) / many));
  for (let r = 0; r + 1 < side.length; r++) { const a = sides[side[r]!]!.from, b = sides[side[r + 1]!]!.from; for (let k = 0; k < many; k++) { const p = a + at[k]!, q = a + at[k + 1]!, s = b + at[k]!, t = b + at[k + 1]!; out.push(p, q, s, q, t, s); } }
  return out;
}

/** The finest form first, and then the lighter ones for further away. */
export function floeGeometry(f: Floe): BufferGeometry[] {
  const b = build, rim = rimOf(f), n = rim.length, big = f.r > 40, off = f.id * 57.31, tall = (x: number, z: number) => TOP + drift(f.x + x, f.z + z);
  // The top, in rings from the snow lip to the middle. Further in half as many points do, then a quarter.
  const lip: readonly [number, number][] = [[0, -0.05], [0.035, -0.012], [0.12, 0.008], [0.36, 0]], inner = big ? [0.03, 0.09, 0.2, 0.36, 0.56, 0.78] : [0.17, 0.34, 0.55, 0.78];
  let last = -1, wide = n, step = 1; const tops: Ring[] = [], sides: Ring[] = [];
  const join = (from: number, many: number, to: number, fewer: number) => { for (let k = 0; k < many; k++) { const c = (k + 1) % many, i = Math.floor((k * fewer) / many), j = Math.floor(((k + 1) * fewer) / many) % fewer; b.triangle(from + k, to + i, from + c); if (i !== j) b.triangle(from + c, to + i, to + j); } };
  lip.forEach(([back, up], r) => {
    const from = b.points; tops.push({ from, count: n });
    for (const [k, e] of rim.entries()) {
      // Towards the middle, as that is always inside. The lip crumbles: in places it has sunk or broken off, in others the wind has banked snow up.
      const o = back * (0.7 + 0.6 * hash(off + k * 2.3 + r)) / Math.hypot(e.x, e.z), x = (e.x - e.nx * e.worn) * (1 - o), z = (e.z - e.nz * e.worn) * (1 - o), sunk = r < 2 ? hash(off + k * 5.1) ** 3 * 0.045 * (2 - r) : 0, bank = r === 1 || r === 2 ? 0.075 * smooth(0.45, 0.8, value(e.s * 0.6, off, 5)) * (0.5 + hash(off + k * 1.3)) : 0; b.point(x, tall(x, z) + up - sunk + bank, z, x, z, 1, r === 0 ? 0.6 : r === 1 ? 0.25 : 0);
    }
    if (last >= 0) join(last, n, from, n); last = from;
  });
  for (const [r, k] of inner.entries()) {
    const from = b.points, fewer = Math.max(6, r === 1 || r === 3 ? wide >> 1 : wide); step = n / fewer; tops.push({ from, count: fewer });
    for (let i = 0; i < fewer; i++) { const e = rim[Math.floor(i * step)]!, x = e.x * (1 - k), z = e.z * (1 - k); b.point(x, tall(x, z), z, x, z, 1, 0); }
    join(last, wide, from, fewer); last = from; wide = fewer;
  }
  const middle = b.point(0, tall(0, 0), 0, 0, 0, 1, 0); for (let k = 0; k < wide; k++) b.triangle(last + k, middle, last + ((k + 1) % wide));

  // The side: snow that hangs over a little, ice, a notch that the waves have cut, and the foot that sticks out under it. The first column comes twice, where the pictures on the side meet themselves.
  const side: readonly [number, number, number, number][] = [[TOP - 0.05, 0, 0, 0.6], [0.37, 0.03, 0.09, 0.45], [0.23, 0.01, 0.13, 0.3], [0.12, 0.07, 0.08, 0.3], [0.055, 0.015, 0.05, 0.4], [-0.1, 0.004, 0.03, 0.2], [-0.9, 0.1, 0.1, 0]], base = b.points;
  for (let r = 0; r < side.length; r++) sides.push({ from: base + r * (n + 1), count: n + 1 });
  const around = rim[0]!.whole, fit = (Math.max(1, Math.round(around / ROUND)) * ROUND) / around;
  // Metres down along the side so far. The pictures on it go by this: by height alone they would be drawn out into ribs where the side is nearly flat. The way out counts three times, as you mostly look along the edge, which makes the foot look far wider than it is long.
  const down = new Float32Array(n + 1), before = new Float32Array(n + 1), high = new Float32Array(n + 1).fill(TOP - 0.05);
  // In some stretches the side has broken roughly, in others it is smooth, and its breaks run down at a slant, here one way and there the other.
  const lean = rim.map((e) => Math.round(3 * value(e.s * 0.29, off, 23) - 1.5)), chip = (k: number, r: number) => rim[(k + lean[k]! * r + 9 * n) % n]!.piece;
  const broken = rim.map((e) => 0.15 + 1.1 * smooth(0.3, 0.7, value(e.s * 0.37, off, 21))), slant = rim.map((e) => smooth(0.4, 0.9, e.room) * (0.34 * (value(e.s * 0.23, off, 22) - 0.5) + 0.14 * (hash(off + e.piece * 4.9) - 0.5)));
  // At the water the sea has eaten small bays into the foot, with tongues of ice left between them. Over a bay the side hangs out a little. Only inwards: a bear stands on the top, which stays as it is.
  const bay = rim.map((e) => Math.min(1, f.r / 3) * (0.24 * smooth(0.4, 0.72, value(e.s * 0.62, off, 31)) + 0.22 * smooth(0.3, 0.8, value(e.s * 1.45, off, 32)) + 0.08 * hash(off + e.piece * 6.1))), eaten = [0, 0, 0.1, 0.65, 1, 1, 0.5];
  for (const [r, [height, back, rough, thin]] of side.entries()) for (let k = 0; k <= n; k++) {
    const e = rim[k % n]!, x0 = e.x - e.nx * e.worn, z0 = e.z - e.nz * e.worn;
    if (r === 0) { b.point(x0, tall(x0, z0) - 0.05 - hash(off + (k % n) * 5.1) ** 3 * 0.09, z0, (k === n ? around + e.s : e.s) * fit, height, 0, thin); down[k] = height; before[k] = e.worn; continue; }
    // Broken above; below, the sea has worn it round. Near the foot the ice reaches out again to where the rules end.
    const o = (r < 4 ? e.worn : r === 4 ? e.worn * 0.35 : 0) + back + rough * (r < 3 ? 0.45 * hash(off + chip(k % n, r) * 3.7 + r * 11) * broken[k % n]! + 0.55 * value(e.s * 1.4, off, r) : value(e.s * 1.2, off, r)) + bay[k % n]! * eaten[r]!, up = height + (r < 2 ? (hash(off + chip(k % n, r) * 1.9 + r * 17) - 0.5) * 0.07 * broken[k % n]! : r < 5 ? (value(e.s * 0.8, off, r + 9) - 0.5) * 0.07 : 0);
    // Along the side, and not at all near its corners, where it would leave the outline.
    const along = slant[k % n]! * Math.min(1, (TOP - up) / 0.35);
    down[k]! -= Math.hypot(3 * (before[k]! - o), high[k]! - up); before[k] = o; high[k] = up;
    b.point(e.x - e.nx * o - e.nz * along, up, e.z - e.nz * o + e.nx * along, ((k === n ? around + e.s : e.s) + along) * fit, down[k]!, 0, thin);
  }
  for (let r = 0; r + 1 < side.length; r++) for (let k = 0; k < n; k++) { const p = base + r * (n + 1) + k, q = p + n + 1; b.triangle(p, p + 1, q); b.triangle(p + 1, q + 1, q); }

  const solid = b.corners;
  // Ice that neighbours have crushed and pushed up, in a few short ridges: one or two large pieces and many small ones. Crumbs lie beside them and along the rim.
  const length = rim.at(-1)!.s, ridges = Math.round(length / 11 + hash(off + 5) * 1.8), blocks = (at: number, seed: number, size: number) => {
    let k = 0; while (k < n - 1 && rim[k]!.s < at) k++; const e = rim[k]!, w = Math.min(0.2, size * (0.34 + 0.14 * hash(seed + 1))), l = Math.min(size * (0.45 + 0.3 * hash(seed)), w * 1.9), h = Math.min(0.13, size * (0.2 + 0.2 * hash(seed + 2))), room = e.worn + w + 0.03 + hash(seed + 3) * Math.max(0, 0.34 - w);
    lump(b, e.x - e.nx * room, e.z - e.nz * room, e, l, w, h, seed, f, tall);
  };
  for (let r = 0; r < ridges; r++) { const middle = hash(off + r * 7.7 + 1) * length, many = 6 + Math.floor(hash(off + r * 3.1) * 6); let at = middle - many * 0.13; for (let k = 0; k < many; k++) { const size = 0.16 + 0.64 * hash(off + r * 13 + k * 2.9) ** 2.2; at += size * 0.5 + 0.06; if (at > 0.5 && at < length - 0.5) blocks(at, off + r * 41 + k * 5.7, size); } }
  const ridged = b.corners, crumbs = Math.min(60, Math.round(length * 0.8)); for (let k = 0; k < crumbs; k++) blocks(hash(off + k * 9.1 + 3) * length, off + k * 6.3 + 500, 0.06 + 0.16 * hash(off + k * 4.7) ** 2);
  return b.done(LIGHTER.map((l) => [...lighter(l, tops, middle, sides), ...b.index.subarray(solid, l.loose === 2 ? b.corners : ridged)]));
}
/** A lump of broken ice, tipped up and half sunk into the snow: no two sides are alike, they meet in a crooked edge and lean in or out, and snow lies on top. Flat faces, so each has corners of its own. */
function lump(b: Build, x: number, z: number, e: Rim, l: number, w: number, h: number, seed: number, f: Floe, tall: (x: number, z: number) => number) {
  const large = l > 0.13, nicked = l > 0.22, corners = large ? 6 : 5, sides = nicked ? 12 : corners, rings = large ? 3 : 2, ground = tall(x, z), tip = (hash(seed + 4) - 0.4) * 1.1, roll = (hash(seed + 5) - 0.5) * 0.8, blue = hash(seed + 6), px: number[] = [], py: number[] = [], pz: number[] = [];
  const turn = hash(seed + 7) * 6.28, yaw = (hash(seed + 8) - 0.5) * (large ? 0.9 : 3), c = Math.cos(yaw), s = Math.sin(yaw);
  for (let r = 0; r < rings; r++) for (let k = 0; k < corners; k++) {
    const a = turn + ((k + (hash(seed + k * 1.3) - 0.5) * 0.85) / corners) * 6.2832, out = (0.62 + 0.38 * hash(seed + k * 2.1 + 9)) * (r === 0 ? 0.6 + 0.35 * hash(seed + k * 3.7 + 21) : r === 1 && large ? 1 : 0.94), u = Math.cos(a) * l * out, v = Math.sin(a) * w * out, p = u * c - v * s, q = u * s + v * c;
    const up = r === 0 ? 0.72 + 0.4 * hash(seed + k * 4.3 + 31) : r === 1 && large ? -0.25 + 0.85 * hash(seed + k * 5.9 + 41) : -1;
    // Never higher than the rules' eye can overlook, never past the rim.
    px.push(x - e.nz * p - e.nx * q); pz.push(z + e.nx * p - e.nz * q); py.push(Math.min(TOP + 0.25, ground + h * 0.1 + up * h * 0.95 + q * tip + p * roll));
  }
  // The edge of the largest is nicked between two corners, here more and there less.
  if (nicked) {
    const [ax, ay, az] = [px.splice(0), py.splice(0), pz.splice(0)];
    for (let r = 0; r < rings; r++) for (let k = 0; k < corners; k++) {
      const i = r * corners + k, j = r * corners + ((k + 1) % corners), t = 0.3 + 0.4 * hash(seed + k * 7.3 + r * 5.1 + 61), inward = 0.18 * hash(seed + k * 8.9 + r * 3.3 + 71), mx = ax[i]! + (ax[j]! - ax[i]!) * t, mz = az[i]! + (az[j]! - az[i]!) * t;
      px.push(ax[i]!, mx + (x - mx) * inward); pz.push(az[i]!, mz + (z - mz) * inward); py.push(ay[i]!, Math.min(TOP + 0.25, ay[i]! + (ay[j]! - ay[i]!) * t + (r < 2 ? (hash(seed + k * 9.7 + r * 2.3 + 81) - 0.6) * h * 0.35 : 0)));
    }
  }
  // At a corner a long one would hang over the water.
  for (let k = 0; k < sides * rings; k++) if (depth(f, px[k]!, pz[k]!).d < 0.01) return;
  // The snow on top reaches a little over the edge, and is highest somewhere near the middle.
  let mx = 0, my = 0, mz = 0; for (let k = 0; k < sides; k++) { const t = (0.5 + hash(seed + k * 6.1 + 51)) / sides; mx += (px[k]! - x) * t; my += (py[k]! - ground) * t; mz += (pz[k]! - z) * t; }
  const middle = b.point(x + mx, Math.min(TOP + 0.25, ground + my + h * 0.22), z + mz, x + mx, z + mz, 0.86, 0), lid = Array.from({ length: sides }, (_, k) => b.point(px[k]!, py[k]!, pz[k]!, px[k]!, pz[k]!, 0.86, 0)); for (let k = 0; k < sides; k++) b.triangle(lid[k]!, middle, lid[(k + 1) % sides]!);
  // The picture on the sides runs around the lump and up, so it is not drawn out on any of them.
  const put = (k: number, around: number) => b.point(px[k]!, py[k]!, pz[k]!, seed + (around * (l + w) * 0.5 * corners) / sides, py[k]! + seed * 0.7, 0.5, k < sides ? 0.75 + 0.25 * blue : k < sides * (rings - 1) ? 0.15 + 0.5 * blue : 0.1 + 0.3 * blue);
  for (let r = 0; r + 1 < rings; r++) for (let k = 0; k < sides; k++) { const m = (k + 1) % sides, p = put(r * sides + k, k), q = put(r * sides + m, k + 1), i = put((r + 1) * sides + k, k), j = put((r + 1) * sides + m, k + 1); if ((k + r) % 2) { b.triangle(p, q, i); b.triangle(q, j, i); } else { b.triangle(p, q, j); b.triangle(p, j, i); } }
}
