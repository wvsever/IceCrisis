/**
 * The coast behind the safe shore: a tidal crack, a stony beach, white slopes with outcrops, a glacier that ends in a bay, and the ranges behind it.
 * Seen from the ice the shore lies towards -z. Nothing here is known to the rules, so nothing solid stands where they say ice or shore.
 */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Material } from 'three';
import { cameraPosition, cameraViewMatrix, exp, float, length, max, mix as blend, normalize, normalView, normalWorldGeometry, output, positionView, positionWorld, smoothstep, texture, vec3, vec4 } from 'three/tsl';
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu';
import { haze } from '../../../../arctic-engine/client/finish.ts';
import { airBehind } from '../../../../arctic-engine/client/weather.ts';
import { shownOf } from '../../../../arctic-engine/picture/film.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { chunk, creased, hash, smooth, value } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { chance, mix } from '../../../../arctic-engine/built/kit.ts';
import { mountains } from '../../../../arctic-engine/land/mountain.ts';
import { NOISE } from '../../../../arctic-engine/tsl/noise.ts';
import { bedded, gravel, rockSurface, seated } from '../../../../arctic-engine/land/rocks.ts';

/** Noise from -1 to 1, with one bump in `wide` metres. */
export const roll = (x: number, z: number, wide: number, seed: number) => value(x / wide + 91.3, z / wide + 47.7, seed) * 2 - 1;
/** The smaller of two distances, rounded where they are nearly the same: headlands and bays instead of corners. */
const least = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** Metres inland, below zero in the sea. The land at home, the cape that comes forward on the left, and the far side of the bay on the right. */
export function inland(x: number, z: number) {
  const ragged = 0.9 * roll(x, z, 9, 1) + 0.5 * roll(x, z, 3.7, 2), wide = roll(x, z, 46, 3) * 9 + ragged;
  // Behind the shore of the rules the edge stays where a bear that walks off it has water to swim in.
  const home = least(-40.2 - z + ragged, 70 - x - (z + 40) * 0.12 + wide * 0.8, 26);
  const cape = least(-108 - x + wide, 20 - z + (x + 108) * 0.22 + wide, 34), far = least(x - 176 + wide, 30 - z + wide - (x - 176) * 0.1, 30);
  return -least(-home, least(-cape, -far, 20), 20);
}
/** The land before anyone built on it. */
function natural(x: number, z: number) {
  const s = inland(x, z); if (s < 0) return Math.max(-3, s * 0.55);
  // A beach, a level terrace that the sea once made, and then the hill.
  const beach = 0.95 * smooth(0, 5, s) + 0.12 * s ** 0.8, bumps = (0.42 * roll(x, z, 7, 4) + 0.18 * roll(x, z, 2.6, 5)) * smooth(1, 7, s);
  const side = smooth(92, 125, Math.abs(x)), t = s - mix(30, 11, side) - mix(15, 7, side) * roll(x, z, 38, 6); if (t <= 0) return beach + bumps;
  // Spurs run down the slope with gullies between them.
  const bend = 16 * roll(x, z, 55, 7), spur = 1 - Math.abs(roll(x + bend, z * 0.45 + bend, 27, 8)), rib = 1 - Math.abs(roll(x - bend * 0.6, z * 0.6, 11, 9));
  const tall = 25 + 15 * roll(x, z, 95, 10), up = (1 - Math.exp(-t / mix(46, 26, side))) * (1 - 0.72 * smooth(100, 185, s));
  let h = tall * up * (0.62 + 0.5 * spur * spur + 0.16 * rib) + 1.5 * roll(x, z, 13, 11) * smooth(0, 20, t);
  // Hard beds stand out as steps of rock, in some places more than in others. They dip, so no step runs level through the picture.
  const thick = 6.5, dip = h + x * 0.07 + z * 0.045 + 3 * roll(x, z, 34, 12) + 60, k = Math.floor(dip / thick), f = dip / thick - k, show = smooth(-0.15, 0.55, roll(x, z, 30, 13) + 0.35 * (hash(k, 3) - 0.5) + 0.35 * side) * smooth(3, 18, t);
  h += (smooth(0.52, 0.8, f) - f) * thick * 0.95 * show;
  return beach + bumps * 0.7 + Math.max(0, h);
}
/** Places that were levelled for something to stand on: middle, how far, and how high above the land there. */
export type Pad = readonly [x: number, z: number, r: number, up?: number];
export function ground(pads: readonly Pad[]) {
  const level = pads.map(([x, z, , up = 0]) => natural(x, z) + up);
  return (x: number, z: number) => { let h = natural(x, z); pads.forEach(([px, pz, r], n) => { const d = Math.hypot(x - px, z - pz); if (d < r + 5) h = mix(h, level[n]!, 1 - smooth(r, r + 5, d)); }); return h; };
}

/** Places along a line that lie `step` apart from a to b, and further and further apart outside. */
function spread(from: number, to: number, a: number, b: number, step: number, grow: number, most: number) {
  const out: number[] = []; for (let v = a; v <= b; v += step) out.push(v);
  for (let v = b, d = step; v < to;) out.push(v += d = Math.min(most, d * grow)); for (let v = a, d = step; v > from;) out.unshift(v -= d = Math.min(most, d * grow)); return out;
}
/** The land as one surface, fine at the shore and coarse behind the hill. What lies under the sea is left out. */
function terrain(height: (x: number, z: number) => number) {
  const xs = spread(-345, 330, -98, 98, 1.35, 1.045, 6), zs = spread(-275, 62, -78, -36, 0.95, 1.035, 5), W = xs.length, at = new Float32Array(W * zs.length * 3), index: number[] = [];
  for (let j = 0, n = 0; j < zs.length; j++) for (let i = 0; i < W; i++, n += 3) { at[n] = xs[i]!; at[n + 1] = height(xs[i]!, zs[j]!); at[n + 2] = zs[j]!; }
  const h = (n: number) => at[n * 3 + 1]!;
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < W; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1; if (Math.max(h(a), h(b), h(c), h(d)) < -0.7) continue;
    // Cut across the way that bends least, so ribs stay sharp.
    if (Math.abs(h(a) - h(d)) < Math.abs(h(b) - h(c))) index.push(a, c, d, a, d, b); else index.push(a, c, b, b, c, d);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

/** The way of the glacier from its front in the bay up the valley and around the corner. */
const FLOW = new CatmullRomCurve3([[124, -168], [129, -215], [135, -285], [124, -340], [72, -372], [14, -418]].map(([x, z]) => new Vector3(x, 0, z)));
/** The glacier: a broken wall of seracs in the water, and behind it the ice with its crevasses. The attribute `deep` is explained in frozen.ts. */
function glacier() {
  const N = 150, UP = 18, BACK = 62, WIDE = 58, long = FLOW.getLength(), at: number[] = [], deep: number[] = [], index: number[] = [], gaps = [-WIDE - 4]; while (gaps.at(-1)! < WIDE) gaps.push(gaps.at(-1)! + 2.6 + 6.5 * hash(gaps.length, 4) ** 1.6);
  const rows = Array.from({ length: BACK }, (_, b) => { const far = long * ((b + 1) / BACK) ** 1.7, p = FLOW.getPointAt(Math.min(1, far / long)), t = FLOW.getTangentAt(Math.min(1, far / long)); return { far, p, t }; }), p0 = FLOW.getPointAt(0), t0 = FLOW.getTangentAt(0);
  for (let i = 0; i <= N; i++) {
    const m = (i / N * 2 - 1) * WIDE, end = Math.min(1, (1 - Math.abs(m) / WIDE) / 0.2), rise = Math.sqrt(end * (2 - end)); let k = 0;
    const place = (y: number) => { const c = m + (value(y * 0.16, m * 0.05, 21) - 0.5) * 2.4; k = 0; while (gaps[k + 2] !== undefined && gaps[k + 1]! < c) k++; return Math.min(c - gaps[k]!, gaps[k + 1]! - c); };
    place(20); const lost = hash(k, 1, 30) < 0.25 ? 0.62 : 1, crest = (17 + 5.5 * value(m * 0.04, 3) + 3 * hash(k, 3, 30)) * lost * rise + 0.4; let out = 0;
    for (let j = 0; j <= UP; j++) {
      // Each serac stands forward or back, leans, and has lost blocks; a crevasse opens between it and the next.
      const u = j / UP, y = -1.2 + (crest + 1.2) * u, near = place(y), block = Math.floor(y / (2.4 + 2 * hash(k, 5)) + hash(k, 6) * 3), open = Math.max(0, 1 - near / (0.45 + 0.9 * hash(k, 7) * u)) * smooth(0.05, 0.4, u);
      out = 5.5 * hash(k, 8) + 2.4 * hash(k, 9) * u + 2 * hash(k, block, 10) + (value(m * 0.8, y * 0.6, 24) - 0.5) * 1.1 + open * (1.5 + 3 * hash(k, 11)) + 1.5 * (1 - smooth(0.03, 0.2, u)) + smooth(0.85, 1, u) * 1.1 + 15 * (m / WIDE) ** 2 + (1 - rise) * 4;
      at.push(p0.x - t0.z * m + t0.x * out, y, p0.z + t0.x * m + t0.z * out); deep.push(Math.min(1, open * 1.2) - 0.35 * smooth(0.75, 1, u) * (1 - open));
    }
    for (const { far, p, t } of rows) {
      const w = m * (1 + 0.22 * smooth(40, 150, far)), b = Math.max(far, out + 0.4), split = Math.max(0, Math.abs(roll(m * 0.35 + b, m * 0.12, 7, 26)) - 0.45) * 2 * mix(3.2, 0.5, smooth(20, 190, far)), level = (20 + 0.2 * far + 3 * (1 - (m / WIDE) ** 2) + 1.6 * roll(m, far, 26, 27)) * (0.25 + 0.75 * rise) - split * rise;
      const near = smooth(0, 26, far - out), y = mix(crest - split * 0.5, level, near); at.push(near < 0.02 ? p0.x - t0.z * m + t0.x * b : p.x - t.z * w, y, near < 0.02 ? p0.z + t0.x * m + t0.z * b : p.z + t.x * w); deep.push(Math.min(0.8, split * 0.4) - 0.2);
    }
  }
  const W = UP + 1 + BACK; for (let i = 0; i < N; i++) for (let j = 0; j + 1 < W; j++) { const a = i * W + j, b = a + W; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('deep', new BufferAttribute(new Float32Array(deep), 1)); g.setIndex(index); return creased(g, 0.7);
}

/** The ranges of Ice Race, turned so that the highest summit stands over the station and a valley opens where the glacier comes down, with the sea in front of them left open. */
function ranges(sun: Vector3) {
  const turn = 0.95, all = mountains({ sun, turn, open: Math.PI / 2 - 0.25 + turn, ends: [1, 1.5], wide: 225 }); all.position.z = 150;
  // They finish themselves. The air is that of this game, and thinner high up, as the summits stand for others that are much further away.
  const thick = length(positionWorld.sub(cameraPosition)).mul(haze).mul(blend(1, 0.5, smoothstep(0, 95, positionWorld.y))) as unknown as Node<'float'>;
  for (const o of all.children) ((o as Mesh).material as MeshStandardNodeMaterial).outputNode = vec4(blend(shownOf(output.rgb as Node<'vec3'>), airBehind, exp(thick.mul(thick).negate()).oneMinus()) as unknown as Node<'vec3'>, 1);
  return all;
}

const ROCK = { light: 0x8d867d, deep: 0x3a3837, glow: 0, rough: 0.6, snow: 0.97, geology: rockSurface } as const;
/** Rock and snow as in Ice Race, and at the sea a beach: stones that come through the snow one by one, dark and wet where the waves reach. */
function shore() {
  const m = iceMaterial(NOISE, ROCK), at = positionWorld.xz, small = texture(gravel(), at.mul(0.31)).toVar(), large = texture(gravel(), at.mul(0.105).add(0.37)).toVar(), big = smoothstep(0.35, 0.6, large.a).toVar();
  const slope = blend(small.xy, large.xy, big).mul(2).sub(1.004), tone = blend(small.z.mul(smoothstep(0.02, 0.35, small.a)), large.z.mul(small.z.mul(0.3).add(0.8)), big), wide = texture(NOISE, at.mul(0.045)).r;
  const soft = length(positionView).mul(0.0035).add(0.1), bare = smoothstep(soft.negate(), soft, max(small.a.mul(0.6), large.a).sub(0.25).add(float(1.02).sub(positionWorld.y).mul(0.75)).add(wide.sub(0.5).mul(1.6))).mul(smoothstep(0.55, 0.8, normalWorldGeometry.y)).toVar(), wet = smoothstep(0.75, 0.15, positionWorld.y.add(wide.sub(0.5).mul(0.5))).toVar();
  const lean = cameraViewMatrix.mul(vec4(slope.x, 0, slope.y, 0)).xyz, stones = blend(vec3(0.045, 0.045, 0.05), vec3(0.31, 0.29, 0.265), tone).mul(wet.mul(0.55).oneMinus());
  m.colorNode = blend(m.colorNode as Node<'vec3'>, stones, bare); m.roughnessNode = blend(m.roughnessNode as Node<'float'>, blend(0.85, 0.32, wet), bare); m.normalNode = normalize(blend(m.normalNode as Node<'vec3'>, normalView.sub(lean), bare)); return m;
}

const UPRIGHT = new Vector3(0, 1, 0);
export const stood = (x: number, y: number, z: number, turn: number, w = 1, h = w, d = w) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UPRIGHT, turn), new Vector3(w, h, d));
/** Everything that belongs to the land. `clear` says where a stone of some size may lie. */
export function coast(sun: Vector3, height: (x: number, z: number) => number, clear: (x: number, z: number, size: number) => boolean) {
  const root = new Group(), random = chance(23), show = (g: BufferGeometry, m: Material, name: string) => { const o = new Mesh(g, m); o.name = name; o.receiveShadow = true; root.add(o); return o; };
  const many = (g: BufferGeometry, m: Material, list: readonly Matrix4[], name: string) => { const o = new InstancedMesh(g, m, list.length); list.forEach((p, n) => o.setMatrixAt(n, p)); o.name = name; o.castShadow = o.receiveShadow = true; root.add(o); };
  const rock = iceMaterial(NOISE, ROCK);
  root.add(ranges(sun)); show(terrain(height), shore(), 'land');
  show(glacier(), iceMaterial(NOISE, { light: 0xd3e8ef, deep: 0x4a8fb4, glow: 0.08, snow: 1, geology: 'glacier' }), 'glacier');

  // Stones: close together where the sea has washed them, and in fields below the outcrops, with bare snow in between.
  const stones: Matrix4[][] = [[], [], []];
  for (let n = 0; n < 8200; n++) {
    const beach = n < 4200, x = beach ? -125 + random() * 215 : -230 + random() * 440, z = beach ? -47 + random() * 9 : -130 + random() * 165, // The rest lie further up; along a far shore they would look like a row of parked cars.
      s = inland(x, z), own = random(), kind = Math.floor(random() * 3), field = roll(x, z, 21, 31) + 0.4 * roll(x, z, 6, 32);
    if (s < (beach ? -0.9 : 13) || s > 80 || random() > (beach ? smooth(-1.2, 0, s) * smooth(5.5, 2.4, s) * smooth(-0.9, 0.2, field) : smooth(0.35, 0.8, field) * 0.75)) continue;
    const size = beach ? 0.12 + own ** 5 * 1.1 : 0.3 + own ** 4 * 2.8; if (!clear(x, z, size)) continue;
    const tall = size * (0.5 + random() * 0.4), y = beach ? height(x, z) + tall * 0.12 : seated(height, x, z, size * 1.1, tall); if (y !== null) stones[kind]!.push(stood(x, y, z, random() * 6.3, size * (0.9 + random() * 0.6), tall, size));
  }
  [2, 9, 15].forEach((seed, n) => many(bedded(seed), rock, stones[n]!, 'stones'));

  // Broken ice in the crack and along the beach: lumps that nobody would take for a place to stand on.
  const brash: Matrix4[][] = [[], [], []], turned = new Quaternion(), axis = new Vector3();
  for (let n = 0; n < 3000; n++) {
    const x = -120 + random() * 215, z = -35.2 - random() * 7.5, s = inland(x, z), size = 0.09 + random() ** 4 * (s > -1.2 ? 1 : 0.5); if (s > 1.6 || s < -5.2 || random() > (s > -2 ? 0.85 : 0.32) * smooth(-0.8, 0.3, roll(x, z, 8, 33)) || z > -35.4 - size) continue;
    // Each lies on one of its broad sides, half in the water or in the snow.
    turned.setFromAxisAngle(axis.set(random() - 0.5, (random() - 0.5) * 7, random() - 0.5).normalize(), random() * 6.3); brash[n % 3]!.push(new Matrix4().compose(new Vector3(x, Math.max(-0.02, height(x, z)) + size * 0.03, z), turned, new Vector3(size * (1.1 + random() * 0.8), size * (0.45 + random() * 0.35), size)));
  }
  const broken = iceMaterial(NOISE, { light: 0xdcebf0, deep: 0x7fb3c8, glow: 0.04, snow: 1, scale: 2.2 }); [6, 11, 19].forEach((seed, n) => many(chunk(seed, 2), broken, brash[n]!, 'brash'));
  return root;
}
