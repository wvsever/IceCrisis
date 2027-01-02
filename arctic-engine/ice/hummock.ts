/** Hummocks: slabs of sea ice that were pressed up into a heap, with the snow that the wind has packed around them. Made in code, each from its own place. */
import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { attribute, cameraViewMatrix, color, float, mix, normalView, positionView, positionWorld, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { MeshSSSNodeMaterial, type MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { clouds } from '../tsl/clouds.ts';
import { frozen } from './frozen.ts';
import { chunk, creased, hash, smooth, value } from './ice-shapes.ts';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rock } from '../sim/floes.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;

/** A slab of a broken floe, about 1 across and 1 thick: straight breaks between a few corners, chipped and stepped, with the upper edge a little worn. With a `taper` it gets narrow and thin towards +x. `light` is for far away: the same corners with straight breaks. */
export function slab(seed: number, taper = 0, light = false) {
  const corners = 4 + Math.floor(hash(seed, 1) * 3), plan: [number, number][] = [];
  const corner = (k: number) => { const n = k % corners, a = ((n + (hash(n, seed, 2) - 0.5) * 0.6) / corners) * Math.PI * 2, r = 0.44 + 0.12 * hash(n, seed, 3); return [Math.cos(a) * r, Math.sin(a) * r] as const; };
  const EACH = light ? 1 : 5, N = corners * EACH;
  // Between the corners the break runs in short straight stretches, some of which have fallen out.
  for (let k = 0; k < corners; k++) { const [ax, az] = corner(k), [bx, bz] = corner(k + 1); for (let e = 0; e < EACH; e++) { const t = (e + (e ? (hash(k * 9 + e, seed, 4) - 0.5) * 0.6 : 0)) / EACH, back = e ? 1 - 0.13 * hash(k * 9 + e, seed, 5) ** 2 : 1; plan.push([(ax + (bx - ax) * t) * back, (az + (bz - az) * t) * back]); } }
  const at: number[] = [], index: number[] = [];
  // From the middle of the top, over the worn edge and down the break to the underside.
  const rows: readonly (readonly [out: number, y: number, rough: number])[] = light ? [[0.97, 0.48, 0.04], [0.92, -0.48, 0.1]] : [[0.55, 0.5, 0], [0.93, 0.49, 0.04], [0.99, 0.4, 0.04], [1, 0.14, 0.1], [0.97, -0.18, 0.16], [0.9, -0.48, 0.1], [0.5, -0.5, 0]];
  at.push(0, 0.5, 0);
  rows.forEach(([out, y, rough], r) => plan.forEach(([x, z], k) => { const o = out - rough * hash(k, seed, 10 + r); at.push(x * o, y - (hash(k, seed, 20 + r) - 0.3) * rough * (r < 3 ? 0.5 : 1.1), z * o); }));
  at.push(0, -0.5, 0); const last = at.length / 3 - 1;
  for (let k = 0; k < N; k++) {
    const l = (k + 1) % N; index.push(0, 1 + l, 1 + k, last, last - N + k, last - N + l);
    for (let r = 0; r + 1 < rows.length; r++) { const a = 1 + r * N + k, b = 1 + r * N + l; index.push(...((k + r) % 2 ? [a, b, a + N, b, b + N, a + N] : [a, b, b + N, a, b + N, a + N])); }
  }
  for (let n = 0; n < at.length; n += 3) { const k = 1 - taper * Math.max(0, at[n]! + 0.15); at[n + 1]! *= k; at[n + 2]! *= k; }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index); return creased(g, 0.42);
}

/** A shape with a list of its corners, each of them once, and of the corner that every point of a triangle lies on. */
interface Shape { normal: Float32Array; corner: ArrayLike<number>; at: Float32Array; out: Float32Array }
function shape(g: BufferGeometry): Shape {
  const normal = g.attributes.normal!.array as Float32Array, bare = new BufferGeometry(); bare.setAttribute('position', g.attributes.position!); const one = mergeVertices(bare, 1e-4); one.computeVertexNormals();
  return { normal, corner: one.index!.array, at: one.attributes.position!.array as Float32Array, out: one.attributes.normal!.array as Float32Array };
}
/** An irregular lump of broken ice that fills a cube of 1 m: uneven breaks, large and small, and corners that fell out. `tall` ones have fewer and longer breaks along x. */
export function lump(seed: number, tall = false) {
  const g = new IcosahedronGeometry(0.9, 3), p = g.attributes.position!, v = new Vector3(), many = tall ? 9 : 11, low = new Vector3(9, 9, 9), high = new Vector3(-9, -9, -9);
  const way = (n: number, salt: number) => { const y = 1 - (2 * (n + 0.5)) / many + (hash(n, seed, salt) - 0.5) * 0.5, a = n * 2.4 + hash(n, seed, salt + 1) * 1.6, r = Math.sqrt(Math.max(0, 1 - y * y)); return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r).normalize(); };
  const cuts = Array.from({ length: many }, (_, n) => ({ way: way(n, 3), far: 0.4 + 0.22 * hash(n, seed, 5) }));
  // Each corner that fell out left a hollow with two or three flat sides.
  const gone = [0, 1, 2].slice(tall ? 1 : 0).map((n) => { const out = way((n * 4 + 1) % many, 6), side = new Vector3(hash(n, seed, 8) - 0.5, hash(n, seed, 9) - 0.5, hash(n, seed, 10) - 0.5).cross(out).normalize(); return { one: out.clone().addScaledVector(side, 0.9).normalize(), two: out.clone().addScaledVector(side, -0.9).normalize(), far: 0.27 + 0.08 * hash(n, seed, 11) }; });
  for (let n = 0; n < p.count; n++) {
    // Pushed back onto the breaks again and again, so corners come to lie where the breaks meet.
    v.fromBufferAttribute(p, n).normalize().multiplyScalar(0.75);
    for (let k = 0; k < 6; k++) for (const c of cuts) { const out = v.dot(c.way) - c.far; if (out > 0) v.addScaledVector(c.way, -out); }
    // A hollow takes away what lies beyond both of its sides, straight back to the nearer one.
    for (const { one, two, far } of gone) { const a = v.dot(one) - far, b = v.dot(two) - far; if (a > 0 && b > 0) v.addScaledVector(a < b ? one : two, -Math.min(a, b)); }
    p.setXYZ(n, v.x, v.y, v.z); low.min(v); high.max(v);
  }
  g.translate(-(low.x + high.x) / 2, -(low.y + high.y) / 2, -(low.z + high.z) / 2); g.scale(1 / (high.x - low.x), 1 / (high.y - low.y), 1 / (high.z - low.z)); return creased(g, 0.4);
}
/** Made once: the pieces of all hummocks are these, turned and stretched. Slabs with four or six corners: those with five look like stars from above. */
const kinds: { sails: Shape[]; slabs: Shape[]; lumps: Shape[] }[] = [];
const shapes = (light: boolean) => kinds[+light] ??= { sails: [32, 30, 35].map((n) => shape(slab(n, 0, light))), slabs: [1, 2, 12, 4, 14, 16].map((n) => shape(slab(n, 0, light))), lumps: [3, 8, 14].map((n) => shape(chunk(n, light ? 0 : 1))) };

/** The way the wind blows, as in the ripples of the snow. */
const WIND = Math.atan2(0.558, 0.83);
/** How far to look for what takes the light away, and how much of it each look stands for. */
const LOOKS = [[0.12, 0.3], [0.32, 0.4], [0.7, 0.3]] as const;

/**
 * The heap at a place, with its foot on the ice at a height of 0. The body fills the circle of the rules. Above the knee nothing stands out more than 0.35 m
 * beyond it; below that only a drift of snow, too low to notice underfoot. Nothing here knows what the place is for: all hummocks get the same kind of heap.
 * The `light` one is for far away: the same slabs in the same places with fewer corners, and no crumbs.
 */
export function hummockGeometry({ x: px, z: pz, r }: Rock, light = false): BufferGeometry {
  const own = (n: number, salt: number) => hash(px * 0.37 + n, pz * 0.53 - n * 3.1, salt), { sails: edges, slabs, lumps } = shapes(light);
  const ridge = own(0, 1) * Math.PI, high = 1.1 + 0.35 * own(0, 2), lee = WIND + (own(0, 3) - 0.5) * 0.7, hollow = lee + (own(0, 4) < 0.5 ? 1 : -1) * (1.3 + 0.5 * own(0, 5)), salt = Math.round(own(0, 6) * 500), most = r + 0.33;
  const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  /** Height of the packed snow: full of dents, steep where the wind has scooped it out, drawn out in the lee. */
  const packed = (x: number, z: number) => {
    const d = Math.hypot(x, z), a = Math.atan2(z, x), edge = r + 0.22 + 0.2 * (value(Math.cos(a) * 1.7 + 9, Math.sin(a) * 1.7 + 9, salt) - 0.5), u = d / edge, scoop = 1 - smooth(0.35, 0.95, apart(a, hollow));
    const body = high * Math.max(0, 1 - u ** 1.5) ** 1.15 * (0.72 + 0.56 * value(x * 1.3 + 20, z * 1.3 + 20, salt + 1)) * (1 + 0.3 * Math.cos(a - lee) * smooth(0, 0.4, d)) + 0.34 * Math.max(0, Math.cos(a - lee)) * smooth(1.05, 0.5, u) * smooth(0, 0.6, d) - scoop * 0.2 * Math.exp(-(((d - r * 0.78) / 0.42) ** 2));
    return Math.max(body, 0) + (0.045 + 0.05 * Math.max(0, Math.cos(a - lee))) * (1 - 0.8 * scoop * smooth(0.8, 1, u));
  };

  // It is asked for so often that a grid of it is worth making first.
  const FINE = 0.15, half = Math.ceil((r + 2.7) / FINE), wide = half * 2 + 1, grid = new Float32Array(wide * wide); for (let j = 0, n = 0; j < wide; j++) for (let i = 0; i < wide; i++) grid[n++] = packed((i - half) * FINE, (j - half) * FINE);
  const snow = (x: number, z: number) => { const u = Math.min(wide - 1.01, Math.max(0, x / FINE + half)), w = Math.min(wide - 1.01, Math.max(0, z / FINE + half)), i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, n = j * wide + i; return (grid[n]! * (1 - a) + grid[n + 1]! * a) * (1 - b) + (grid[n + wide]! * (1 - a) + grid[n + wide + 1]! * a) * b; };

  interface Piece { shape: Shape; at: Matrix4; back: Matrix4; reach: number; mid: Vector3; box: boolean }
  const pieces: Piece[] = [], v = new Vector3(), UP = new Vector3(0, 1, 0);
  /** `way` and `tilt`: where its upper side looks. `lift` is measured from the snow to its middle. */
  const lay = (shape: Shape, x: number, z: number, lift: number, way: number, tilt: number, spin: number, size: Vector3, box: boolean) => {
    const q = new Quaternion().setFromUnitVectors(UP, v.set(Math.cos(way) * Math.sin(tilt), Math.cos(tilt), Math.sin(way) * Math.sin(tilt))).multiply(new Quaternion().setFromAxisAngle(UP, spin)), mid = new Vector3(x, snow(x, z) + lift, z), at = new Matrix4(), p = shape.at;
    // What stands out too far is moved in, or lowered.
    for (let pass = 0; pass < 6; pass++) {
      at.compose(mid, q, size); let out = 0, ox = 0, oz = 0, top = 0;
      for (let n = 0; n < p.length; n += 3) { v.set(p[n]!, p[n + 1]!, p[n + 2]!).applyMatrix4(at); top = Math.max(top, v.y); if (v.y < 0.08) continue; const l = Math.hypot(v.x, v.z), o = l - most; if (o > out) { out = o; ox = v.x / l; oz = v.z / l; } }
      if (out <= 0.005 && top <= 3.45) break; mid.x -= ox * out * 1.05; mid.z -= oz * out * 1.05; mid.y -= Math.max(0, top - 3.45); if (pass > 2) size.multiplyScalar(0.93);
    }
    pieces.push({ shape, at, back: at.clone().invert(), reach: Math.hypot(size.x, size.y, size.z) * 0.5, mid, box });
  };
  // The pieces come from one floe, so they are about as thick as each other.
  const floe = 0.24 + 0.1 * own(0, 7), thick = (n: number) => floe * (0.85 + 0.35 * own(n, 7)), pick = <T,>(list: readonly T[], n: number) => list[Math.floor(own(n, 8) * list.length)]!;
  // The slabs that were pushed up highest stand on edge, one behind the other and all much the same way, as the pressure came from one side.
  const sails = 2 + Math.floor(own(0, 9) * 2);
  for (let n = 0; n < sails; n++) {
    const first = n === Math.floor(own(1, 9) * sails), along = (n - (sails - 1) / 2) * 0.6 + (own(n, 10) - 0.5) * 0.3, across = (own(n, 11) - 0.5) * 0.7, tall = first ? 3 + 0.45 * own(n, 12) : 1.9 + 0.5 * own(n, 12);
    // Its long side goes up, and its foot stands so far out that the top comes to lie over the heap.
    const way = ridge + Math.PI / 2 + (own(n, 13) - 0.5) * 0.9, spin = Math.PI - way + (own(n, 15) - 0.5) * 0.8, tilt = 0.93 + 0.3 * own(n, 14), foot = tall * Math.cos(tilt) * 0.36;
    lay(pick(edges, n), Math.cos(ridge) * along - Math.sin(ridge) * across + Math.cos(way) * foot, Math.sin(ridge) * along + Math.cos(ridge) * across + Math.sin(way) * foot, tall * 0.26, way, tilt, spin, new Vector3(tall, thick(n) * 1.4, (first ? 1.5 : 1.1) + 0.6 * own(n, 16)), true);
  }
  // Others slid up and lie against them, in two storeys all around: the lower ones flatter and wider.
  for (const [many, from, out, up, steep, size] of [[9, 20, 0.62, 0.14, 0.3, 1.5], [7, 30, 0.42, 0.34, 0.55, 1.35], [4, 120, 0.22, 0.62, 0.7, 1.15]] as const) for (let n = 0; n < many; n++) {
    const k = n + from, a = ridge + ((n + (own(k, 18) - 0.5) * 0.8) / many) * Math.PI * 2, d = r * (out + 0.16 * (own(k, 19) - 0.5));
    lay(pick(slabs, k), Math.cos(a) * d, Math.sin(a) * d, up * (0.4 + own(k, 20)), a + (own(k, 21) - 0.5) * 1.2, steep + 0.6 * own(k, 22) ** 1.4, own(k, 23) * 6.3, new Vector3(size * (0.45 + 0.85 * own(k, 24) ** 1.5), thick(k) * (0.9 + 0.8 * own(k, 24)), size * (0.45 + 0.5 * own(k, 25))), true);
  }
  // Blocks at the foot, but for the lee side, where the snow lies over them, and crumbs in between.
  for (let n = 0; n < 15; n++) { const k = n + 40, a = lee + (0.13 + (n / 15) * 0.74 + own(k, 26) * 0.07) * Math.PI * 2, d = r * (n % 2 ? 0.9 + 0.08 * own(k, 27) : 0.62 + 0.2 * own(k, 27)), s = 0.5 + 0.45 * own(k, 28); lay(own(k, 29) < 0.75 ? pick(slabs, k) : pick(lumps, k), Math.cos(a) * d, Math.sin(a) * d, -0.03, own(k, 30) * 6.3, own(k, 31) * 0.65, own(k, 32) * 6.3, new Vector3(s * 1.3, 0.3 + s * 0.35, s), true); }
  if (!light) for (let n = 0; n < 22; n++) { const k = n + 80, a = own(k, 33) * 6.3, d = r * (0.3 + 0.8 * own(k, 34)), s = 0.12 + 0.26 * own(k, 35) ** 2; lay(pick(lumps, k), Math.cos(a) * d, Math.sin(a) * d, s * 0.2 + own(k, 39) * 0.25, own(k, 36) * 6.3, own(k, 37) * 3, own(k, 38) * 6.3, new Vector3(s * 1.4, s, s), false); }

  // The snow in rings around the middle: close together at the edge of the body, further apart in the drift, which is longest in the lee.
  const ROUND = light ? 24 : 72, BODY = light ? 7 : 20, DRIFT = light ? 3 : 7, rings = BODY + DRIFT + 1, count = pieces.reduce((n, p) => n + p.shape.corner.length, 0), total = count + rings * ROUND;
  const at = new Float32Array(total * 3), normal = new Float32Array(total * 3), pile = new Float32Array(total * 3), index = new Uint32Array(count + (rings - 1) * ROUND * 6);
  /** How open to the sky a place is, 1 for free: by looking a little way out for snow and for the pieces that are `near` enough to be met. Written out in numbers, as it is asked ten thousand times. */
  const free = (p: Vector3, n: Vector3, near: readonly Piece[]) => {
    let shut = 0;
    for (const [far, share] of LOOKS) {
      const x = p.x + n.x * far * 0.75, y = p.y + n.y * far * 0.75 + far * 0.45, z = p.z + n.z * far * 0.75; if (y < snow(x, z)) { shut += share; continue; }
      for (const { mid, reach, back: { elements: e } } of near) {
        const a = x - mid.x, b = y - mid.y, c = z - mid.z; if (a * a + b * b + c * c > reach * reach || Math.abs(e[1]! * a + e[5]! * b + e[9]! * c) > 0.5) continue;
        if (Math.abs(e[0]! * a + e[4]! * b + e[8]! * c) < 0.42 && Math.abs(e[2]! * a + e[6]! * b + e[10]! * c) < 0.42) { shut += share; break; }
      }
    }
    return 1 - shut;
  }, solid = pieces.filter((o) => o.box);
  let to = 0; const p = new Vector3(), m = new Vector3(), turned = new Matrix4();
  for (const { shape, at: put, mid, reach } of pieces) {
    const near = solid.filter((o) => o.mid.distanceTo(mid) < o.reach + reach + 0.8);
    turned.copy(put).invert().transpose(); const many = shape.at.length / 3, place = new Float32Array(many * 3), light = new Float32Array(many).fill(0.7), white = new Float32Array(many), deep = new Uint8Array(many);
    for (let n = 0; n < many; n++) {
      p.fromArray(shape.at, n * 3).applyMatrix4(put); m.fromArray(shape.out, n * 3).transformDirection(turned); p.toArray(place, n * 3);
      // Snow has blown up against the pieces, a little above the place where they come out of it.
      const over = p.y - snow(p.x, p.z); white[n] = 1 - smooth(0, 0.45, over); if (over < -0.05) deep[n] = 1; else light[n] = free(p, m, near);
    }
    // Written out in numbers, as this runs for some forty thousand points of each heap.
    const e = turned.elements, from = shape.normal, [e0, e1, e2, , e4, e5, e6, , e8, e9, e10] = e as unknown as number[];
    for (let n = 0; n < shape.corner.length; n++) {
      // What lies wholly under the snow is left out.
      if (n % 3 === 0 && deep[shape.corner[n]!] && deep[shape.corner[n + 1]!] && deep[shape.corner[n + 2]!]) { n += 2; continue; }
      const c = shape.corner[n]!, i = n * 3, o = to * 3, j = c * 3, x = from[i]!, y = from[i + 1]!, z = from[i + 2]!, a = e0! * x + e4! * y + e8! * z, b = e1! * x + e5! * y + e9! * z, d = e2! * x + e6! * y + e10! * z, l = 1 / Math.sqrt(a * a + b * b + d * d);
      normal[o] = a * l; normal[o + 1] = b * l; normal[o + 2] = d * l; at[o] = place[j]!; at[o + 1] = place[j + 1]!; at[o + 2] = place[j + 2]!; pile[o] = light[c]!; pile[o + 1] = white[c]!; pile[o + 2] = 1; index[to] = to++;
    }
  }
  const first = to; for (let i = 0; i < rings; i++) for (let k = 0; k < ROUND; k++, to++) {
    const a = (k / ROUND) * Math.PI * 2, far = r + 0.75 + 1.5 * Math.max(0, Math.cos(a - lee)) ** 3 + 0.35 * value(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5, salt + 3), t = Math.max(0, i - BODY) / DRIFT, d = i <= BODY ? (i / BODY) ** 0.8 * (r + 0.3) : r + 0.3 + (far - r - 0.3) * t, x = Math.cos(a) * d, z = Math.sin(a) * d, e = FINE, y = snow(x, z);
    p.set(x, y, z); m.set(snow(x - e, z) - snow(x + e, z), 2 * e, snow(x, z - e) - snow(x, z + e)).normalize(); at.set([x, y, z], to * 3); normal.set([m.x, m.y, m.z], to * 3); pile.set([free(p, m, solid), 1, 1 - smooth(0, 1, t)], to * 3);
  }
  // Pieces come first in the list: the edge of the drift is seen through, and what lies behind it has to be there already.
  let i = first; for (let a = 0; a < rings - 1; a++) for (let k = 0; k < ROUND; k++) { const o = first + a * ROUND + k, l = first + a * ROUND + ((k + 1) % ROUND); index.set([o, l, o + ROUND, l, l + ROUND, o + ROUND], i); i += 6; }
  const g = new BufferGeometry(); for (const [name, list] of [['position', at], ['normal', normal], ['pile', pile]] as const) g.setAttribute(name, new BufferAttribute(list.slice(0, to * 3), 3)); g.setIndex(new BufferAttribute(index.slice(0, i), 1)); return g;
}

let look: MeshStandardNodeMaterial | null = null;
/** Ice as in Ice Race, with packed snow and with blue in the depths of the heap. `pile` is how open a place is, how much snow lies on it, and how much of it is seen. */
export function hummockMaterial(): MeshStandardNodeMaterial {
  if (look) return look;
  const m = look = new MeshSSSNodeMaterial({ metalness: 0, ior: 1.31 }), ice = frozen({ snow: float(1), glow: float(0.07), rough: float(0.3), scale: float(1), deep: color(0x8fbfd2) as unknown as Vec3, light: color(0xe4edf0) as unknown as Vec3 } as Parameters<typeof frozen>[0], false, false);
  const pile = varying(attribute('pile', 'vec3')) as unknown as Vec3, p = positionWorld, picture = (by: number, a: Node<'vec2'>) => texture(clouds(), a.mul(by)) as unknown as Vec4;
  // Seen from above, with so little of the height that it is not drawn out into streaks on the slopes of the snow.
  const flat = p.xz.add(p.y.mul(vec2(0.26, 0.2))), cloud = picture(0.31, flat).z, broad = picture(0.06, p.xz).z;
  const packed = smoothstep(0.43, 0.56, pile.y.add(cloud.sub(0.5).mul(1.1))) as unknown as Float, open = pile.x, deep = open.oneMinus();
  const white = mix(vec3(0.68, 0.77, 0.86), vec3(0.88, 0.9, 0.915), smoothstep(0.3, 0.64, cloud.mul(0.6).add(broad.mul(0.4))));
  const inIce = mix(vec3(1), vec3(0.3, 0.55, 0.69), deep), inSnow = mix(vec3(1), vec3(0.55, 0.72, 0.87), deep);
  m.colorNode = vec4(mix(ice.colorNode.mul(inIce), white.mul(inSnow), packed), pile.z);
  m.roughnessNode = mix(ice.roughnessNode, 0.9, packed); m.aoNode = open.mul(0.7).add(0.3);
  // Fine grain on all of it, for the eye of a bear that stands right beside it.
  const grain = picture(1.9, flat).xy.mul(2).sub(1.004), near = positionView.z.mul(0.06).exp(), tilt = cameraViewMatrix.mul(vec4(grain.x, 0, grain.y, 0)).xyz.mul(near.mul(0.3)), smoothed = mix(ice.normalNode, normalView, packed.mul(0.75));
  m.normalNode = smoothed.sub(tilt.sub(smoothed.mul(tilt.dot(smoothed)))).normalize();
  // Preserve snow cover and occlusion masks on the incident-light thickness lobe.
  Object.assign(m, ice, {
    colorNode: m.colorNode, roughnessNode: m.roughnessNode, normalNode: m.normalNode,
    thicknessColorNode: ice.thicknessColorNode.mul(packed.oneMinus()).mul(open.mul(0.5).add(0.5)),
  });
  // The thin edge of the drift lies on the ice and throws no shadow on it.
  m.maskShadowNode = pile.z.greaterThan(0.999); m.transparent = true; return m;
}
