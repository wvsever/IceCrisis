/** Walruses and ringed seals that rest on the ice, made in code: a skin drawn over soft masses, so every part grows out of the next one. */
import { BufferAttribute, BufferGeometry, Color, DataTexture, Euler, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Quaternion, RepeatWrapping, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cross, dFdx, dFdy, dot, float, mix, normalize, normalView, positionView, sign, smoothstep, texture, uv, vec3 } from 'three/tsl';

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x: number, y: number, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const value = (x: number, y: number, s = 0) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
type P3 = readonly [number, number, number];

/** A soft mass between two places with a radius at each. */
interface Mass { a: Vector3; b: Vector3; ra: number; rb: number }
const far = (m: Mass, p: Vector3) => {
  const x = m.b.x - m.a.x, y = m.b.y - m.a.y, z = m.b.z - m.a.z, px = p.x - m.a.x, py = p.y - m.a.y, pz = p.z - m.a.z, h = Math.max(0, Math.min(1, (px * x + py * y + pz * z) / (x * x + y * y + z * z || 1)));
  const u = px - x * h, w = py - y * h, l = pz - z * h; return Math.sqrt(u * u + w * w + l * l) - m.ra - (m.rb - m.ra) * h;
};
/** All masses melted together over `soft` metres. */
const melted = (list: readonly Mass[], p: Vector3, soft: number) => { let d = 9; for (const m of list) { const e = far(m, p), h = Math.max(0, 1 - Math.abs(d - e) / soft); d = Math.min(d, e) - h * h * soft * 0.25; } return d; };

/** The line through some stops, without corners. */
export const bent = (stops: readonly (readonly number[])[], t: number): number[] => { const s = Math.min(stops.length - 1.0001, t * (stops.length - 1)), i = Math.floor(s), u = s - i, q = (k: number) => stops[Math.max(0, Math.min(stops.length - 1, k))]!, [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)]; return b!.map((_, k) => 0.5 * (2 * b![k]! + (c![k]! - a![k]!) * u + (2 * a![k]! - 5 * b![k]! + 4 * c![k]! - d![k]!) * u * u + (3 * b![k]! - a![k]! - 3 * c![k]! + d![k]!) * u * u * u)); };
const trunk = (body: readonly (readonly number[])[]): Mass[] => { const n = (body.length - 1) * 2, at = Array.from({ length: n + 1 }, (_, i) => bent(body, i / n) as [number, number, number, number]); return at.slice(1).map(([x, y, z, rb], i) => ({ a: v(at[i]![0], at[i]![1], at[i]![2]), b: v(x, y, z), ra: at[i]![3], rb })); };

/** Where the head is and which way it looks. */
interface Head { at: P3; pitch: number; yaw: number; roll?: number; size: number }
const headFrame = ({ at, pitch, yaw, roll = 0, size }: Head) => new Matrix4().compose(v(...at), new Quaternion().setFromEuler(new Euler(-pitch, yaw, roll, 'YXZ')), v(size, size, size));

interface Skin {
  masses: Mass[]; /** Melting distance on the body and on the head. */ soft: number; softHead: number;
  /** The line that the rows of the skin go around, from the tail to the middle of the head. */ spine: Vector3[]; look: Vector3;
  rows: number; around: number; face: number;
  /** Moves the skin outwards by this much: `t` runs from 0 at the tail to 1 at the head and to 2 at the nose, `a` is 0 at the side, a quarter turn on top. */
  fold: (p: Vector3, t: number, a: number) => number;
  colour: (p: Vector3, t: number, a: number, crease: number, up: number) => Color;
  /** Repeats of the hide around the body. */ wraps: number; /** Metres for one repeat along it. */ grain: number;
}

/** The skin of a body. The rows stand across the spine and fan out over the tail and the face, and every place is brought to the melted masses from outside. */
function skinned({ masses, soft, softHead, spine, look, rows, around, face, fold, colour, wraps, grain }: Skin) {
  const TAIL = 5, all = rows + face + TAIL, at: number[] = [], paint: number[] = [], uvs: number[] = [], index: number[] = [], folds: number[] = [], ts: number[] = [], dirs: number[] = [], outs: number[] = [], lines: number[] = [];
  const stops = spine.map((p) => p.toArray()), line = (t: number) => v(...(bent(stops, t) as unknown as P3));
  // The way in begins a little outside of the place found in the row before.
  const was: number[] = []; let along = 0; const last = new Vector3(), p = new Vector3(), dir = new Vector3(), side = new Vector3(), UP = v(0, 1, 0);
  for (let i = 0; i <= all; i++) {
    // More rows towards the neck, where the folds are.
    const s = Math.max(0, Math.min(1, (i - TAIL) / rows)), t = 1 - (1 - s) ** 1.25, c = line(t), ahead = t > 0.985 ? look.clone() : line(Math.min(1, t + 0.02)).sub(line(Math.max(0, t - 0.02))).normalize();
    if (t > 0.86) ahead.lerp(look, smooth(0.86, 1, t)).normalize();
    const lean = i < TAIL ? -(1 - i / TAIL) * Math.PI / 2 : i > rows + TAIL ? ((i - rows - TAIL) / face) * Math.PI / 2 : 0, up = new Vector3(), T = t + (lean > 0 ? lean / (Math.PI / 2) : 0);
    side.copy(UP).cross(ahead).normalize(); up.copy(ahead).cross(side);
    if (i) along += Math.max(c.distanceTo(last), 0) + (lean ? 0.035 : 0); last.copy(c);
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2 - Math.PI / 2, blur = lean > 0 ? softHead : soft + (softHead - soft) * smooth(0.8, 1, t);
      dir.copy(side).multiplyScalar(Math.cos(a) * Math.cos(lean)).addScaledVector(up, Math.sin(a) * Math.cos(lean)).addScaledVector(ahead, Math.sin(lean)).normalize();
      let r = i ? was[j]! + 0.16 : 1.3; for (let n = 0; n < 40; n++) { const d = melted(masses, p.copy(c).addScaledVector(dir, r), blur); if (d < 0.001 || r <= 0) break; r -= d * 0.95; }
      was[j] = Math.max(0, r); p.copy(c).addScaledVector(dir, was[j]!); at.push(p.x, p.y, p.z); dirs.push(dir.x, dir.y, dir.z); outs.push(side.x * Math.cos(a), side.y * Math.cos(a), side.z * Math.cos(a)); lines.push(T, a, along);
      if (i < all && j < around) { const k = i * (around + 1) + j, l = k + around + 1; index.push(k, k + 1, l, k + 1, l + 1, l); }
    }
  }
  // Where the rows meet under the chin they are drawn even, which leaves the head itself as it is.
  const row = around + 1; for (let pass = 0; pass < 5; pass++) { const from = at.slice(); for (let i = 2; i < all - 1; i++) { const T = lines[i * row * 3]!, k = 0.7 * smooth(0.6, 0.75, T) * smooth(1.2, 1.02, T); if (k > 0) for (let j = 0; j <= around; j++) for (let e = 0; e < 3; e++) { const n = (i * row + j) * 3 + e, l = (i * row + ((j + around - 1) % around)) * 3 + e, r = (i * row + ((j + 1) % around)) * 3 + e; at[n] = from[n]! * (1 - k) + (from[n - row * 3]! + from[n + row * 3]! + from[l]! + from[r]!) * k * 0.25; } } }
  for (let i = 0; i <= all; i++) {
    for (let j = 0; j <= around; j++) {
      const n = (i * row + j) * 3, [T, a, far] = [lines[n]!, lines[n + 1]!, lines[n + 2]!]; p.fromArray(at, n); dir.fromArray(dirs, n); side.fromArray(outs, n); const f = fold(p, T, a); p.addScaledVector(dir, f);
      // The weight rests on the ice: what would hang lower is flat there and swells sideways.
      if (p.y < 0.09) { const deep = 0.09 - p.y; p.y = 0.09 * Math.exp(-deep / 0.09) - 0.02; p.addScaledVector(side, Math.min(0.09, deep * 0.35)); }
      p.toArray(at, n); folds.push(f); ts.push(T); uvs.push((j / around) * wraps, far / grain);
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals();
  // The first and the last corner of a row are the same place, and so are all of the two ends.
  const n = g.attributes.normal!, m = new Vector3(), o = new Vector3();
  for (let i = 0; i <= all; i++) { const a = i * (around + 1), b = a + around; m.fromBufferAttribute(n, a).add(o.fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, m.x, m.y, m.z); n.setXYZ(b, m.x, m.y, m.z); }
  for (const i of [0, all]) { const a = i * (around + 1); m.set(0, 0, 0); const b = a + (i ? -1 : 1) * (around + 1); for (let j = 0; j < around; j++) m.add(o.fromBufferAttribute(n, b + j)); m.normalize(); for (let j = 0; j <= around; j++) n.setXYZ(a + j, m.x, m.y, m.z); }
  for (let k = 0; k < ts.length; k++) { const c = colour(p.fromArray(at, k * 3), ts[k]!, ((k % (around + 1)) / around) * Math.PI * 2 - Math.PI / 2, folds[k]!, n.getY(k)); paint.push(c.r, c.g, c.b); }
  g.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); return g;
}

/** A limb or a tusk: oval rings along a line. Each stop is [x, y, z, half width, half thickness]; `wide` is the way in which it is wide. */
export function limb(stops: readonly (readonly [number, number, number, number, number])[], wide: P3, sides: number, steps: number, colour: (u: number, a: number) => Color, toes = 0) {
  const at: number[] = [], paint: number[] = [], uvs: number[] = [], index: number[] = [], rows = (stops.length - 1) * steps, w = v(...wide).normalize(), get = (t: number) => bent(stops, t);
  for (let i = 0; i <= rows; i++) {
    const t = 1 - (1 - i / rows) ** 1.5, round = Math.sqrt(1 - smooth(0.8, 1, t) ** 2 * 0.98), s = get(t), ahead = v(...(get(Math.min(1, t + 0.02)).slice(0, 3) as unknown as P3)).sub(v(...(get(Math.max(0, t - 0.02)).slice(0, 3) as unknown as P3))).normalize(), side = w.clone().addScaledVector(ahead, -w.dot(ahead)).normalize(), up = ahead.clone().cross(side), end = i === rows;
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), hw = end ? 0 : Math.max(0, s[3]!) * round, ht = end ? 0 : Math.max(0, s[4]!);
      // Toes: ridges on the paddle that also reach a little further.
      const ridge = toes ? smooth(0.45, 0.8, t) * Math.cos(x * Math.PI * toes * 0.5 + 0.4) : 0, reach = toes ? smooth(0.75, 1, t) * (0.03 * Math.cos(x * Math.PI * toes * 0.5 + 0.4)) : 0;
      at.push(s[0]! + side.x * x * hw + up.x * y * ht * (1 + ridge * 0.3) + ahead.x * reach, s[1]! + side.y * x * hw + up.y * y * ht * (1 + ridge * 0.3) + ahead.y * reach, s[2]! + side.z * x * hw + up.z * y * ht * (1 + ridge * 0.3) + ahead.z * reach);
      const c = colour(t, a).clone().multiplyScalar(1 + ridge * 0.18); paint.push(c.r, c.g, c.b); uvs.push(j / sides, t * 0.8);
      if (i < rows && j < sides) { const k = i * (sides + 1) + j, l = k + sides + 1; index.push(k, k + 1, l, k + 1, l + 1, l); }
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); g.computeVertexNormals();
  const n = g.attributes.normal!, m = new Vector3(), o = new Vector3(); for (let i = 0; i <= rows; i++) { const a = i * (sides + 1), b = a + sides; m.fromBufferAttribute(n, a).add(o.fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, m.x, m.y, m.z); n.setXYZ(b, m.x, m.y, m.z); }
  g.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); return g;
}
/** A small ball, for an eye. Black is what the material makes wet. */
export const ball = (at: Vector3, r: number, colour: number) => limb([[at.x, at.y - r, at.z, 0.001, 0.001], [at.x, at.y - r * 0.6, at.z, r * 0.8, r * 0.8], [at.x, at.y, at.z, r, r], [at.x, at.y + r * 0.6, at.z, r * 0.8, r * 0.8], [at.x, at.y + r, at.z, 0.001, 0.001]], [1, 0, 0], 7, 1, () => new Color(colour));

/** What makes one walrus different from another. */
interface Walrus { /** The line of the body from the hips to the chest. */ body: readonly (readonly [number, number, number, number])[]; head: Head; /** Metres of tusk; none for the very young. */ tusk: number; fat: number; pink: number; dark: number; bumps: number; /** Shoulder, elbow, wrist and tip of each fore flipper. */ arms: readonly (readonly P3[])[]; hind: number; size: number }
export function walrus({ body, head, tusk, pink, dark, bumps, arms, hind, size }: Walrus) {
  const H = headFrame(head), h = (x: number, y: number, z: number) => v(x, y, z).applyMatrix4(H), k = head.size, masses = trunk(body);
  const chest = body[body.length - 1]!, neck = v(chest[0], chest[1], chest[2]);
  masses.push({ a: neck, b: h(0, -0.02, -0.12), ra: chest[3] * 0.96, rb: 0.235 * k });
  const skull = masses.length;
  masses.push({ a: h(0, 0.03, -0.06), b: h(0, 0.02, 0.06), ra: 0.175 * k, rb: 0.15 * k }, { a: h(0, 0.045, 0.05), b: h(0, 0.02, 0.2), ra: 0.115 * k, rb: 0.085 * k });
  for (const s of [-1, 1]) masses.push({ a: h(s * 0.075, -0.045, 0.17), b: h(s * 0.105, -0.075, 0.185), ra: 0.105 * k, rb: 0.098 * k }, { a: h(s * 0.1, 0.075, 0.03), b: h(s * 0.09, 0.06, 0.07), ra: 0.055 * k, rb: 0.045 * k });
  masses.push({ a: h(0, -0.12, 0.02), b: h(0, -0.15, 0.14), ra: 0.1 * k, rb: 0.062 * k });
  // The shoulders stand out where the flippers begin.
  for (const a of arms) { const s = v(...a[0]!), e = v(...a[1]!); masses.push({ a: s.clone().lerp(neck, 0.35), b: s.clone().lerp(e, 0.45), ra: 0.24 * size, rb: 0.17 * size }); } void skull;
  /** The place on the skin that is seen from `from` towards `to`, both on the head. */
  const onSkin = (from: P3, to: P3) => { const p = h(...from), d = h(...to).sub(p).normalize(); for (let n = 0; n < 40; n++) { const r = melted(masses, p, 0.055 * k); if (r < 0.001) break; p.addScaledVector(d, r); } return p; };
  const spine = [...body.map(([x, y, z]) => v(x, y, z)), neck.clone().lerp(h(0, 0, -0.1), 0.55), h(0, -0.02, 0.05)], look = v(0, 0, 1).transformDirection(H), I = H.clone().invert(), q = new Vector3();
  const base = new Color(0x7e6050).lerp(new Color(0xa87d6d), pink), deep = new Color(0x3b2720), pale = new Color(0xb08f7c), brown = new Color(0x4c362c); base.lerp(brown, dark);
  /** Folds of hide around the neck and shoulders, deepest at the nape, and finer ones on the flanks. Below zero is a crease. */
  const fold = (p: Vector3, t: number) => {
    q.copy(p).applyMatrix4(I); const face = smooth(-0.14, 0.02, q.z), nape = smooth(0.42, 0.66, t) * (1 - face), wander = value(p.x * 3 + 5, p.y * 3.4 + p.z, 3) * 2.6 + value(p.z * 2 + p.x * 3, p.y * 5, 4) * 1.4;
    const wave = (u: number) => { const f = u - Math.floor(u); return Math.sqrt(Math.sin(f * Math.PI)); }, big = wave(t * 15 + wander), small = wave(t * 31 + wander * 1.7);
    let d = nape * (big - 0.75) * 0.05 * size + (1 - face) * smooth(0.08, 0.3, t) * (small - 0.75) * 0.013 * size;
    if (bumps) d += nape * bumps * 0.022 * smooth(0.62, 0.8, value(p.x * 11 + p.y * 7, p.z * 11 + p.y * 5, 6));
    // Nostrils: two slits on top of the muzzle, a line between the pads, and the mouth below them.
    if (face > 0) { const s = Math.abs(q.x); d -= face * k * (0.022 * smooth(0.03, 0.008, Math.abs(s - 0.034)) * smooth(0.06, 0.02, Math.abs(q.y - 0.035)) * smooth(0.2, 0.24, q.z) + 0.02 * smooth(0.02, 0, s) * smooth(0.02, -0.02, q.y) * smooth(0.16, 0.24, q.z)); }
    return d;
  };
  const colour = (p: Vector3, t: number, a: number, d: number, up: number) => {
    q.copy(p).applyMatrix4(I); const c = base.clone(), face = smooth(-0.1, 0.05, q.z), pads = smooth(0.1, 0.17, q.z) * smooth(0.06, -0.01, q.y);
    c.lerp(pale, 0.38 * smooth(0.35, 0.75, value(p.x * 2.6 + 3, p.z * 2.6 + p.y * 2, 5)) + 0.35 * smooth(0.012, 0.03, d)); c.lerp(deep, smooth(-0.002, -0.026 * size, d) * (face > 0.5 ? 0.9 : 0.72));
    c.lerp(pale, pads * 0.75); c.multiplyScalar(0.86 + 0.28 * value(p.x * 9, p.z * 9 + p.y * 9, 8)); c.lerp(brown, 0.35 * smooth(0.3, 0.02, t));
    // Little light comes under the belly and the chin.
    c.multiplyScalar(0.62 + 0.38 * smooth(-0.75, 0.15, up)); c.multiplyScalar(0.55 + 0.45 * smooth(-0.02, 0.2, p.y)); void a; return c;
  };
  const parts = [skinned({ masses, soft: 0.2 * size, softHead: 0.055 * k, spine, look, rows: 50, around: 30, face: 14, fold, colour, wraps: 5, grain: 0.8 })];
  const flipper = (u: number, a: number) => base.clone().lerp(brown, 0.12 + 0.4 * u).multiplyScalar(Math.sin(a) > -0.2 ? 0.9 : 0.6);
  for (const [n, list] of arms.entries()) { const s = n ? 1 : -1, [a, b, c, d] = list as [P3, P3, P3, P3], w = v(...d).sub(v(...c)).cross(v(0, 1, 0)); parts.push(limb([[...a, 0.21 * size, 0.19 * size], [...b, 0.2 * size, 0.16 * size], [...c, 0.19 * size, 0.085 * size], [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2 + 0.01, (c[2] + d[2]) / 2, 0.23 * size, 0.045 * size], [...d, 0.15 * size, 0.018 * size]], [w.x * s, w.y * s, w.z * s], 11, 3, flipper, 5)); }
  // Hind flippers: two folded fans that lie on the ice behind, one a little over the other.
  { const [x, y, z] = body[0]!; for (const s of [-1, 1]) { const o = hind + s * 0.42, dx = Math.sin(o), dz = -Math.cos(o), p = (r: number, up: number, w: number, th: number) => [x + s * 0.07 * size + dx * r * size, up * size, z + dz * r * size, w * size, th * size] as const; parts.push(limb([[x + s * 0.05 * size, y * 0.8, z + 0.1 * size, 0.12 * size, 0.11 * size], p(0.14, 0.12, 0.1, 0.075), p(0.32, 0.055, 0.12, 0.045), p(0.5, 0.04, 0.17, 0.03), p(0.66, 0.03, 0.16, 0.012)], [dz * -1, s * 0.12, dx], 11, 3, flipper, 5)); } }
  // Tusks come out from under the lip, in front of the corners of the mouth.
  if (tusk) for (const s of [-1, 1]) { const t = (u: number): P3 => { const p = h(s * (0.098 - 0.006 * u + 0.028 * u * u), -0.09 - (tusk / k) * u, 0.2 - 0.035 * u - 0.1 * u * u); return [p.x, p.y, p.z]; }; parts.push(limb([[...t(0), 0.029 * k, 0.024 * k], [...t(0.3), 0.027 * k, 0.022 * k], [...t(0.6), 0.022 * k, 0.018 * k], [...t(0.85), 0.014 * k, 0.011 * k], [...t(1), 0.003, 0.003]], [1, 0, 0], 7, 2, (u) => new Color(0xb79f78).lerp(new Color(0xe6dcc4), smooth(0, 0.35, u)))); }
  for (const s of [-1, 1]) parts.push(ball(onSkin([s * 0.4, 0.09, 0.2], [s * 0.05, 0.07, 0.05]), 0.021 * k, 0x050403));
  // Stiff bristles in rows on the pads, longest at the bottom.
  { const at: number[] = [], paint: number[] = [], c = new Color(0xcdb994), n = v(0, 0, 0); for (const s of [-1, 1]) for (let row = 0; row < 5; row++) for (let i = 0; i < 9; i++) { const a = 0.15 + (i / 8) * 1.35, b = 0.35 - row * 0.3, r = 0.1, d = v(s * Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)), o = v(s * 0.088, -0.062, 0.178).addScaledVector(d, r), l = (0.045 + 0.018 * row) * (0.75 + 0.5 * hash(i, row, 40 + s)), tip = o.clone().addScaledVector(d, l).add(v(0, -l * 0.55, 0)), w = v(-d.z, 0, d.x).multiplyScalar(0.0035), u = v(0, 0.0035, 0); for (const [e, f] of [[w, u], [u, w], [u.clone().negate(), w.clone().negate()]] as const) for (const p of [o.clone().add(e), o.clone().add(f), tip]) { n.copy(p).applyMatrix4(H); at.push(n.x, n.y, n.z); paint.push(c.r, c.g, c.b); } }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((at.length / 3) * 2), 2)); g.setIndex(Array.from({ length: at.length / 3 }, (_, i) => i)); g.computeVertexNormals(); parts.push(g); }
  return mergeGeometries(parts)!;
}

/** Heavy animals at rest, in metres: a bull that has propped himself up, one that rests his tusks on the ice, a cow that looks round, and a calf. */
export const WALRUSES: readonly Walrus[] = [
  { size: 1, body: [[0, 0.2, -1.55, 0.13], [0, 0.32, -1.1, 0.3], [0, 0.46, -0.45, 0.5], [0, 0.62, 0.2, 0.56], [0.02, 0.9, 0.62, 0.47]], head: { at: [0.1, 1.4, 1.0], pitch: 0.12, yaw: 0.35, size: 1.12 }, tusk: 0.5, fat: 1, pink: 0.55, dark: 0, bumps: 1, arms: [[[-0.4, 0.55, 0.42], [-0.66, 0.4, 0.5], [-0.72, 0.09, 0.58], [-1, 0.035, 0.86]], [[0.42, 0.55, 0.42], [0.68, 0.4, 0.46], [0.74, 0.09, 0.5], [1.06, 0.035, 0.7]]], hind: 0.25 },
  { size: 1, body: [[0.25, 0.2, -1.55, 0.13], [0.16, 0.32, -1.1, 0.3], [0, 0.46, -0.45, 0.51], [-0.02, 0.52, 0.2, 0.55], [0.03, 0.56, 0.66, 0.45]], head: { at: [0.13, 0.62, 1.2], pitch: 0.02, yaw: 0.25, roll: 0.08, size: 1.08 }, tusk: 0.46, fat: 1, pink: 0.85, dark: 0, bumps: 0.6, arms: [[[-0.42, 0.36, 0.4], [-0.68, 0.2, 0.36], [-0.8, 0.07, 0.2], [-1.0, 0.035, -0.12]], [[0.42, 0.36, 0.42], [0.66, 0.2, 0.5], [0.76, 0.07, 0.62], [0.98, 0.035, 0.9]]], hind: -0.5 },
  { size: 0.88, body: [[-0.3, 0.18, -1.3, 0.12], [-0.17, 0.28, -0.92, 0.26], [0, 0.4, -0.36, 0.43], [0, 0.48, 0.18, 0.47], [0.05, 0.6, 0.55, 0.37]], head: { at: [0.34, 0.92, 0.9], pitch: 0.16, yaw: 0.95, size: 0.95 }, tusk: 0.3, fat: 0.9, pink: 0.3, dark: 0.25, bumps: 0, arms: [[[-0.34, 0.36, 0.36], [-0.55, 0.22, 0.42], [-0.62, 0.07, 0.52], [-0.78, 0.03, 0.8]], [[0.36, 0.36, 0.32], [0.58, 0.22, 0.3], [0.68, 0.07, 0.26], [0.95, 0.03, 0.16]]], hind: 0.55 },
  { size: 0.55, body: [[0.05, 0.12, -0.78, 0.08], [0.04, 0.18, -0.55, 0.16], [0, 0.25, -0.2, 0.26], [0, 0.31, 0.12, 0.28], [0, 0.42, 0.34, 0.21]], head: { at: [-0.06, 0.62, 0.55], pitch: 0.22, yaw: -0.4, size: 0.72 }, tusk: 0, fat: 0.8, pink: 0, dark: 0.6, bumps: 0, arms: [[[-0.2, 0.24, 0.22], [-0.33, 0.15, 0.25], [-0.38, 0.05, 0.3], [-0.52, 0.02, 0.46]], [[0.2, 0.24, 0.22], [0.33, 0.15, 0.24], [0.38, 0.05, 0.27], [0.54, 0.02, 0.38]]], hind: 0.2 },
];

/** A ringed seal: a fat spindle with a small round head, big eyes and a short muzzle. */
interface Seal { body: readonly (readonly [number, number, number, number])[]; head: Head; hind: number; tail: number }
export function seal({ body, head, hind, tail }: Seal) {
  const H = headFrame(head), h = (x: number, y: number, z: number) => v(x, y, z).applyMatrix4(H), masses = trunk(body);
  const chest = body[body.length - 1]!, neck = v(chest[0], chest[1], chest[2]); masses.push({ a: neck, b: h(0, -0.005, -0.03), ra: chest[3], rb: 0.082 }, { a: h(0, 0.008, 0), b: h(0, 0, 0.035), ra: 0.077, rb: 0.062 }, { a: h(0, -0.008, 0.06), b: h(0, -0.014, 0.098), ra: 0.038, rb: 0.03 });
  for (const s of [-1, 1]) masses.push({ a: h(s * 0.016, -0.02, 0.092), b: h(s * 0.021, -0.022, 0.097), ra: 0.025, rb: 0.024 });
  const spine = [...body.map(([x, y, z]) => v(x, y, z)), neck.clone().lerp(h(0, 0, 0), 0.6), h(0, -0.005, 0.03)], look = v(0, 0, 1).transformDirection(H), I = H.clone().invert(), q = new Vector3(), back = new Color(0x4a4d4f), side = new Color(0x74736d), belly = new Color(0xb3aa98), nose = new Color(0x17181a);
  const parts = [skinned({ masses, soft: 0.1, softHead: 0.022, spine, look, rows: 24, around: 20, face: 10, wraps: 3, grain: 0.42, fold: (p) => { q.copy(p).applyMatrix4(I); const s = Math.abs(q.x); return -0.006 * smooth(0.012, 0.004, Math.abs(s - 0.008)) * smooth(0.115, 0.122, q.z) * smooth(0.018, 0.006, Math.abs(q.y + 0.004)); },
    colour: (p, _t, _a, _d, up) => { q.copy(p).applyMatrix4(I); const c = belly.clone().lerp(side, smooth(-0.55, 0, up)).lerp(back, smooth(0, 0.75, up)); c.lerp(back, 0.5 * smooth(-0.06, 0.03, q.z) * smooth(-0.02, 0.03, q.y)); c.lerp(nose, smooth(0.114, 0.124, q.z) * smooth(0.02, 0.012, Math.abs(q.x)) * smooth(-0.018, -0.008, q.y)); return c.multiplyScalar(0.6 + 0.4 * smooth(-0.01, 0.1, p.y)); } })];
  const skin = (u: number, a: number) => side.clone().lerp(back, 0.6 + 0.4 * u).multiplyScalar(Math.sin(a) > -0.2 ? 0.92 : 0.65), [cx, cy, cz, cr] = body[body.length - 2]!;
  for (const s of [-1, 1]) {
    parts.push(limb([[cx + s * cr * 0.75, cy * 0.62, cz + 0.06, 0.05, 0.045], [cx + s * (cr + 0.035), 0.075, cz + 0.06, 0.05, 0.026], [cx + s * (cr + 0.075), 0.03, cz - 0.01, 0.052, 0.016], [cx + s * (cr + 0.1), 0.016, cz - 0.1, 0.03, 0.007]], [0.3, 0, 1], 8, 3, skin, 5));
    const [x, y, z] = body[0]!, o = hind + s * 0.3, dx = Math.sin(o), dz = -Math.cos(o), p = (r: number, w: number, t: number) => [x + s * 0.025 + dx * r, y + tail * r, z + dz * r, w, t] as const; parts.push(limb([[x + s * 0.015, y, z + 0.05, 0.045, 0.04], p(0.06, 0.036, 0.024), p(0.14, 0.05, 0.013), p(0.23, 0.066, 0.006)], [-dz * 0.8, s * 0.5, dx], 8, 3, skin, 5));
    parts.push(ball(h(s * 0.0505, 0.026, 0.063), 0.0145, 0x030303));
  }
  const at: number[] = [], n = new Vector3(); for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const o = v(s * 0.034, -0.012 - (i % 3) * 0.008, 0.1 - Math.floor(i / 3) * 0.006), tip = o.clone().add(v(s * (0.045 + 0.02 * hash(i, 3, 1)), -0.012 - (i % 3) * 0.012, 0.012 - Math.floor(i / 3) * 0.014)); for (const p of [o, o.clone().add(v(0, 0.0018, 0)), tip, tip, o.clone().add(v(0, 0.0018, 0)), o]) { n.copy(p).applyMatrix4(H); at.push(n.x, n.y, n.z); } }
  const g = new BufferGeometry(), c = new Color(0xc9c4b8); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(at.map((_, i) => [c.r, c.g, c.b][i % 3]!)), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((at.length / 3) * 2), 2)); g.setIndex(Array.from({ length: at.length / 3 }, (_, i) => i)); g.computeVertexNormals(); parts.push(g);
  return mergeGeometries(parts)!;
}
/** One that looks out for bears, one that bends its tail up, and one that sleeps. */
export const SEALS: readonly Seal[] = [
  { body: [[0.04, 0.11, -0.62, 0.045], [0.02, 0.15, -0.42, 0.11], [0, 0.2, -0.12, 0.2], [0, 0.21, 0.14, 0.2], [0, 0.25, 0.33, 0.135]], head: { at: [0.03, 0.4, 0.53], pitch: 0.12, yaw: 0.3, size: 1 }, hind: 0.2, tail: 0 },
  { body: [[0, 0.3, -0.64, 0.045], [0, 0.22, -0.45, 0.1], [0, 0.2, -0.14, 0.2], [0, 0.21, 0.14, 0.2], [-0.02, 0.25, 0.33, 0.13]], head: { at: [-0.1, 0.38, 0.51], pitch: 0.3, yaw: -0.7, size: 1 }, hind: 0, tail: 0.75 },
  { body: [[-0.16, 0.08, -0.6, 0.045], [-0.09, 0.13, -0.42, 0.105], [0, 0.19, -0.13, 0.2], [0, 0.18, 0.15, 0.19], [0.03, 0.14, 0.36, 0.12]], head: { at: [0.1, 0.09, 0.56], pitch: -0.06, yaw: 0.4, roll: 0.3, size: 1 }, hind: -0.4, tail: 0 },
];

/** The hide, one repeat: R pale rings and spots of a ringed seal, G fine wrinkles that run around the body. */
export function hide(size = 256) {
  const data = new Uint8Array(size * size * 4), rings = Array.from({ length: 49 }, (_, n) => ({ x: ((n % 7) + 0.5 * (Math.floor(n / 7) % 2) + 0.75 * hash(n, 1)) / 7, y: (Math.floor(n / 7) + 0.75 * hash(n, 2)) / 7, r: 0.026 + 0.036 * hash(n, 3), long: 0.75 + 0.5 * hash(n, 4), p: hash(n, 5) * 6 }));
  const nets = new Map<number, Float32Array>(), net = (x: number, y: number, a: number, b: number, s: number) => {
    let own = nets.get(s); if (!own) nets.set(s, own = Float32Array.from({ length: a * b }, (_, n) => hash(n % a, Math.floor(n / a), s)));
    const i = Math.floor(x), j = Math.floor(y), u = x - i, w = y - j, e = u * u * (3 - 2 * u), f = w * w * (3 - 2 * w), l = i % a, m = (i + 1) % a, o = (j % b) * a, q = ((j + 1) % b) * a; return (own[o + l]! * (1 - e) + own[o + m]! * e) * (1 - f) + (own[q + l]! * (1 - e) + own[q + m]! * e) * f;
  };
  const ring = new Float32Array(size * size);
  for (const { x, y, r, long, p } of rings) { const R = Math.ceil(r * 1.6 * size); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const u = i / size, w = (j / size) * long, a = Math.atan2(w, u), d = Math.hypot(u, w) / (r * (1 + 0.2 * Math.sin(a * 2 + p) + 0.12 * Math.sin(a * 3 + p * 2))), k = smooth(0.38, 0.16, Math.abs(d - 0.95)) * (0.5 + 0.5 * Math.sin(a + p) ** 2) * (0.6 + 0.4 * hash(p, 8)), n = ((Math.round(y * size) + j + size * 2) % size) * size + ((Math.round(x * size) + i + size * 2) % size); ring[n] = Math.max(ring[n]!, k); } }
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    const u = x / size, w = y / size, bend = net(u * 5, w * 5, 5, 5, 9) * 0.16, line = (many: number, s: number) => { const f = (w + bend) * many + net(u * 7, w * 9, 7, 9, s) * 1.5, g = f - Math.floor(f); return Math.abs(g - 0.5) * 2; };
    // The lines come and go, so that they do not look like the rings of a tree.
    const seen = (s: number, many: number) => smooth(0.35, 0.75, net(u * many, w * many * 1.6, many, Math.round(many * 1.6), s)), wrinkle = 1 - 0.55 * line(17, 11) ** 4 * seen(21, 10) - 0.4 * line(41, 12) ** 3 * seen(22, 15) - 0.3 * net(u * 25, w * 60, 25, 60, 23); data.set([ring[n]! * 255, Math.max(0, wrinkle) * 255, net(u * 40, w * 40, 40, 40, 13) * 255, 255], n * 4);
  }
  const t = new DataTexture(data, size, size); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** One texture sample for the pattern, and the relief from how it changes on the screen. */
function skinOf(picture: DataTexture, spotted: boolean) {
  const m = new MeshStandardNodeMaterial(), c = attribute<'vec3'>('color', 'vec3'), s = texture(picture, uv()), glossy = smoothstep(0.012, 0.004, c.r), dull = glossy.oneMinus(), g = s.g.toVar();
  m.colorNode = spotted ? c.mul(s.b.mul(0.16).add(0.92)).mul(mix(vec3(1), vec3(1.95, 1.9, 1.75), s.r.mul(smoothstep(0.32, 0.12, c.r)).mul(dull))) : c.mul(mix(float(1), g.mul(0.5).add(0.55).mul(s.b.mul(0.14).add(0.93)), dull));
  m.roughnessNode = mix(float(spotted ? 0.52 : 0.72), 0.08, glossy);
  if (!spotted) {
    const px = dFdx(positionView), py = dFdy(positionView), n = normalView, a = cross(py, n), b = cross(n, px), det = dot(px, a), height = g.mul(0.006), slope = a.mul(dFdx(height)).add(b.mul(dFdy(height))).mul(sign(det)) as unknown as Node<'vec3'>;
    m.normalNode = normalize(n.mul(det.abs()).sub(slope.mul(dull)));
  }
  return m;
}

/** Where an animal lies: its shape, its place, the way it looks and its size. */
export interface Rest { shape: number; x: number; z: number; turn: number; size: number }
/** All animals of a course, each on the slope of the ice below it. */
export function resting(seals: readonly Rest[], walruses: readonly Rest[], ground: (x: number, z: number) => number): Group {
  const root = new Group(), picture = hide(), skins = [skinOf(picture, true), skinOf(picture, false)] as const;
  // Animals of one shape that lie near each other are one thing to draw, so those on the far side of the lap cost nothing.
  const put = <T>(list: readonly Rest[], shapes: readonly T[], make: (shape: T) => BufferGeometry, skin: MeshStandardNodeMaterial, reach: number) => shapes.forEach((shape, n) => {
    const herds: Rest[][] = []; for (const r of list) if (r.shape === n) { const h = herds.find(([o]) => Math.hypot(o!.x - r.x, o!.z - r.z) < 40); if (h) h.push(r); else herds.push([r]); }
    const g = herds.length ? make(shape) : undefined; for (const mine of herds) { const o = new InstancedMesh(g, skin, mine.length);
    mine.forEach(({ x, z, turn, size }, i) => {
      const r = reach * size, s = Math.sin(turn), c = Math.cos(turn), front = ground(x + s * r, z + c * r), back = ground(x - s * r, z - c * r), left = ground(x + c * r * 0.4, z - s * r * 0.4), right = ground(x - c * r * 0.4, z + s * r * 0.4), Z = v(s * 2 * r, front - back, c * 2 * r).normalize(), X = v(c * 0.8 * r, left - right, -s * 0.8 * r).normalize(), Y = Z.clone().cross(X).normalize(); X.copy(Y).cross(Z);
      o.setMatrixAt(i, new Matrix4().makeBasis(X, Y, Z).scale(v(size, size, size)).setPosition(x, (front + back + left + right + 2 * ground(x, z)) / 6 - 0.015, z));
    });
    o.castShadow = o.receiveShadow = true; root.add(o); }
  });
  put(seals, SEALS, seal, skins[0], 0.45); put(walruses, WALRUSES, walrus, skins[1], 0.95); return root;
}
