/** The floes that drift across the passage. They are where the rules have them, and at the water they are as round and as wide as what a boat hits. */
import { BufferAttribute, BufferGeometry, Group, Mesh, Quaternion, Vector3, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { swell, type Fall } from '../sim/calving.ts';
import type { Obstacle } from '../sim/track.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { chunk, creased, hash, plate, smooth, value } from '../../../../arctic-engine/ice/ice-shapes.ts';

/** Corners around, and rings from the middle to the edge as a share of the radius. */
const SIDES = 44, RINGS = [0.2, 0.42, 0.62, 0.78, 0.89, 0.955] as const;
/**
 * A thick floe of old pack ice of `size` metres from its middle: snow in low drifts on top, a rim where it has ground against others, a broken side
 * that the sea has cut into, and a foot under the water. On one side blocks have been pushed up on it.
 */
export function floe(seed: number, size: number): BufferGeometry {
  const rnd = (n: number, salt = 0) => hash(n, seed, salt), at: number[] = [], index: number[] = [], heavy = rnd(1) * 6.28;
  // Straight breaks between a few corners, but never far from the circle of the rules.
  const corners = Array.from({ length: 11 }, (_, n) => ((n + (rnd(n, 2) - 0.5) * 0.6) / 11) * Math.PI * 2);
  const edge = (a: number) => {
    const b = ((a % 6.2832) + 6.2832) % 6.2832; let n = corners.findIndex((c) => c > b); if (n < 0) n = 0;
    const from = corners[(n + 10) % 11]! - (n === 0 && b < corners[0]! ? 6.2832 : 0), to = corners[n]! + (n === 0 && b > corners[0]! ? 6.2832 : 0), half = (to - from) / 2, mid = (from + to) / 2;
    return size * Math.min(1.03, 1.025 * Math.cos(half) / Math.cos(b - mid) + (value(b * 7, seed, 3) - 0.5) * 0.03);
  };
  const free = 0.46 + 0.05 * rnd(3), top = (x: number, z: number, k: number, a: number) => free - 0.05 + 0.1 * value(x * 0.9 + 20, z * 0.9 + 20, seed) + 0.05 * value(x * 2.6 + 9, z * 2.6 + 9, seed + 4)
    + 0.13 * smooth(0.6, 0.86, k) * smooth(1, 0.9, k) * (0.35 + value(a * 3 + 9, 2, seed)) + 0.06 * Math.cos(a - heavy) * k;
  // [share of the edge, height] down the side: the worn upper edge, the break, the groove at the water, and the foot.
  const side = [(a: number) => [0.985, free - 0.03 + 0.06 * Math.cos(a - heavy) - 0.05 * value(a * 5, 1, seed)], (a: number) => [1, free * 0.62 + 0.05 * value(a * 6, 4, seed)], (a: number) => [0.985 - 0.03 * value(a * 6, 7, seed), 0.13], () => [1, -0.02], (a: number) => [1.02, -0.22 - 0.1 * value(a * 4, 5, seed)], () => [0.86, -0.75]] as const;
  at.push(0, top(0, 0, 0, 0), 0);
  for (const k of RINGS) for (let n = 0; n < SIDES; n++) { const a = (n / SIDES) * Math.PI * 2, r = edge(a) * k, x = Math.cos(a) * r, z = Math.sin(a) * r; at.push(x, top(x, z, k, a), z); }
  for (const ring of side) for (let n = 0; n < SIDES; n++) { const a = (n / SIDES) * Math.PI * 2, [k, y] = ring(a) as [number, number], r = edge(a) * k; at.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  const all = RINGS.length + side.length;
  for (let n = 0; n < SIDES; n++) { const l = (n + 1) % SIDES; index.push(0, 1 + l, 1 + n); for (let k = 0; k + 1 < all; k++) { const a = 1 + k * SIDES + n, b = 1 + k * SIDES + l; index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); } }
  const body = new BufferGeometry(); body.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); body.setIndex(index);
  const parts = [creased(body, 0.7)], turn = new Quaternion(), axis = new Vector3();
  // What was pushed up lies well inside the edge.
  for (let n = 0; n < 7; n++) {
    const a = heavy + (rnd(n, 11) - 0.5) * 1.7, w = 0.32 + rnd(n, 12) ** 2 * 0.75, r = size * 0.9 - w * 0.62 - rnd(n, 13) * size * 0.3, g = n % 3 === 2 ? chunk(seed + n, 0) : plate(seed * 3 + n, 7, 0.3), x = Math.cos(a) * r, z = Math.sin(a) * r;
    g.scale(w, 0.55 + w * 0.4, w); g.applyQuaternion(turn.setFromAxisAngle(axis.set(Math.cos(n * 2.4), 0, Math.sin(n * 2.4)), 0.12 + rnd(n, 14) * 0.6)); g.translate(x, top(x, z, r / size, a) + w * 0.12, z); parts.push(g);
  }
  return mergeGeometries(parts)!;
}

export class Floes {
  readonly root = new Group();
  private readonly pieces: Mesh[];

  constructor(noise: Texture, floes: readonly Obstacle[]) {
    const ice = iceMaterial(noise, { snow: 0.95, light: 0xcfe6ee, deep: 0x3d8fb4, glow: 0.1, rough: 0.2, drifts: true });
    this.pieces = floes.map(({ radius }, n) => { const o = new Mesh(floe(n * 7 + 3, radius), ice); o.name = 'floe'; o.castShadow = o.receiveShadow = true; o.rotation.order = 'YXZ'; o.userData.moves = true; this.root.add(o); return o; });
  }

  /** `floes`: where the rules have them now, in the order in which they were given at first. */
  update(time: number, falls: readonly Fall[], floes: readonly Obstacle[]) {
    this.pieces.forEach((o, n) => {
      const { x, z } = floes[n]!, w = swell(falls, x, z, 6);
      o.position.set(x, Math.sin(time * 0.8 + n * 2.1) * 0.035 + w.h, z); o.rotation.set(Math.sin(time * 0.62 + n * 1.3) * 0.016 - w.sz * 0.6, Math.sin(time * 0.09 + n) * 0.12, Math.sin(time * 0.71 + n * 2.9) * 0.018 + w.sx * 0.6);
    });
  }
}
