/** What lies around the course: mountains, and a landmark for each part of the lap, so you know where you are. Nothing here can be hit. */
import { BufferAttribute, BufferGeometry, Euler, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Material, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PACK_ICE, bank, LENGTH, nearest, pointAt } from '../sim/pack-ice.ts';
import type { Slab } from './collapse.ts';
import { brokenGlacier, GLACIER, rubble, TUNNEL, tunnel } from './glacier.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { boulder, heap, rockSurface } from '../../../../arctic-engine/land/rocks.ts';
import { chunk } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { Air, type Flight } from './air.ts';
import { resting, type Rest } from './animals.ts';
import type { Ground } from './setting.ts';

/** Parts of the lap with a landmark, all on the left, which is the outside. */
const CLIFFS = [0.492, 0.628] as const;
/** Where seals rest: place on the lap, side, how many. The broken ice leaves these places free. */
const SEALS = [[0.022, 1, 6], [0.255, 1, 6], [0.76, 1, 5], [0.985, -1, 5]] as const;
/** Free of broken ice as well: basalt columns and boulders stand here, too close for an animal. */
const BARE = [[0.185, -1], [0.437, 1], [0.59, 1]] as const;
/** Where walruses lie: place on the lap, side, and which of the shapes in animals.ts. */
const WALRUSES = [[0.888, -1, [0, 2, 3, 1, 2, 0, 1]], [0.9, 1, [1, 0, 2, 3, 1, 0]]] as const;
export const sealsNear = (s: number, side: number) => [...SEALS, ...BARE].some(([part, way]) => way === side && Math.abs(part * LENGTH - s) < 5.5) || WALRUSES.some(([part, way]) => way === side && Math.abs(part * LENGTH - s) < 9);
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

/**
 * Dark cliffs: beds of rock on each other, cut by upright joints into blocks that stand out or have fallen out. Where a bed draws back lies a ledge.
 * The rows and columns of points run along the edges of the blocks, so these are straight, and worn by a narrow slope of their own.
 */
function cliffs() {
  const SHAPES = [2, 9, 15].map((n) => boulder(n));
  const s0 = CLIFFS[0] * LENGTH, s1 = CLIFFS[1] * LENGTH, HEIGHT = 21, TOP = 9, BACK = 30, at: number[] = [], stones: { shape: BufferGeometry; at: Matrix4 }[] = [];
  const along: { s: number; joint: number }[] = [], up: { y: number; bed: number; part: number }[] = [];
  for (let s = s0, joint = 0; s < s1; joint++) { const wide = 0.9 + 2.3 * hash(joint, 11) ** 1.4; for (const f of [0.05, 0.36, 0.66, 0.95]) along.push({ s: Math.min(s1, s + wide * f), joint }); s += wide; }
  for (let y = 0, bed = 0; y < 1; bed++) { const thick = (0.55 + 1.9 * hash(bed, 12) ** 1.6) / HEIGHT; for (const f of [0.04, 0.5, 0.96]) up.push({ y: Math.min(1, y + thick * f), bed, part: f }); y += thick; }
  const long = along.length - 1, wide = up.length - 1 + TOP;
  along.forEach(({ s, joint }, i) => {
    const end = Math.min(1, Math.min(i, long - i) / (long * 0.2)), rise = Math.sqrt(end * (2 - end)) * (0.78 + 0.34 * value(s * 0.05, 3)), foot = bank(s, -1).edge + 3.6;
    // Bays and buttresses, and here and there a chimney where the rock between two joints has gone.
    const bay = value(s * 0.075, 1) * 6 + value(s * 0.19, 2.5) * 2.2, fault = Math.floor(joint / 6 + hash(Math.floor(joint / 6), 15) * 0.5), chimney = hash(joint, 13) < 0.13 ? 1.3 + hash(joint, 14) * 1.4 : 0, crest = (value(s * 0.11, 8) - 0.4) * 8 + hash(joint, 3) * 1.5 + (hash(fault, 16) - 0.5) * 3;
    const pile = (1.6 + 3.8 * value(s * 0.1, 21) + chimney) * rise; let back = 0, calm = 0, last = -1, y = 0, out = 0;
    for (const { y: v, bed, part } of up) {
      // Beds are not level, are moved up or down along faults, and draw back by more in one place than in another.
      if (bed !== last) { if (last >= 0) { const ledge = 3.4 * smooth(0.56, 0.86, value(s * 0.13 + bed * 3.7, bed * 1.9, 5)); back += 0.03 + ledge * (0.35 + hash(joint >> 1, bed, 6)); calm += 0.03 + ledge * 0.85; } last = bed; }
      const group = hash(joint, bed, 1) < 0.4 ? joint - 1 : joint, block = (hash(group, bed, 2) - 0.5) * 0.9 + (hash(joint, Math.floor((bed + joint % 3) / 4), 4) - 0.5) * 1.7;
      y = -1 + (HEIGHT * rise + 1) * v + (crest + (value(s * 0.06, 6) - 0.5) * 3) * rise * v + (hash(fault, 17) - 0.5) * 2.4 * rise * Math.min(1, v * 6) * Math.min(1, (1 - v) * 6); out = 3.4 + back + bay * v + chimney * (0.5 + 0.5 * v) - block + (value(s * 1.4, y * 1.4, 7) - 0.5) * 0.22 + (part === 0.5 ? -0.07 : 0);
      // Fallen stone and snow lie against the foot at the slope at which they come to rest.
      const lies = (pile - y) * 1.35 + (value(s * 0.8, y * 0.9, 17) - 0.5) * 0.5; if (y < pile) out = Math.max(0.1, out - Math.max(0, lies));
      const p = pointAt(s, -(foot + out + (1 - rise) * 3)); at.push(p.x, y, p.z);
    }
    // On top the snow hides the joints: within a few metres of the edge the land is the same for all blocks.
    const level = HEIGHT * rise + ((value(s * 0.11, 8) - 0.4) * 8 + 0.75 + (value(s * 0.06, 6) - 0.5) * 3) * rise;
    for (let k = 1; k <= TOP; k++) {
      const f = (k / TOP) ** 1.5, joined = smooth(0, 0.11, f), p = pointAt(s, -(foot + out + (3.4 + calm + bay - out) * joined + (1 - rise) * 3 + f * BACK)), high = y + (level - y) * joined + 0.12 + f * (1 - f) * HEIGHT * 0.4 * rise + (value(s * 0.12, k * 0.7, 9) - 0.5) * 0.8 * rise * joined - (HEIGHT * rise + 5) * Math.max(0, f - 0.55) / 0.45; at.push(p.x, high, p.z);
    }
    // Blocks that came down, the largest at the bottom.
    if (rise > 0.4) for (let n = 0; n < 2; n++) {
      const f = hash(i, n, 31), size = (0.2 + 0.95 * hash(i, n, 32) ** 3) * (1.25 - f * 0.6), y = pile * (0.12 + 0.62 * f), p = pointAt(s, -(foot + 3.4 + bay * 0.1 + chimney * 0.5 - (pile - y) * 1.35 + 0.1)), q = new Quaternion().setFromEuler(new Euler(hash(i, n, 33) * 6, hash(i, n, 34) * 6, 0));
      if (3.4 - (pile - y) * 1.35 > size * 0.5) stones.push({ shape: SHAPES[(i + n) % 3]!, at: new Matrix4().compose(new Vector3(p.x, y + size * 0.1, p.z), q, new Vector3(size * 1.15, size * 0.9, size)) });
    }
  });
  const face = surface(at, wide, long, false); return mergeGeometries([face, heap(stones)])!;
}

export class Land {
  readonly root = new Group();
  /** The glacier and the cliffs, from which ice falls. */
  readonly walls: Mesh[];
  readonly slabs: Slab[]; /** Old ice of the glacier. */ readonly old: Material;
  private readonly air: Air;

  constructor(noise: Texture, ground: (x: number, z: number) => number, mountains: Ground['mountains']) {
    const rock = iceMaterial(noise, { light: 0x776f67, deep: 0x2c2b2a, glow: 0, rough: 0.65, snow: 1, geology: rockSurface });
    const blue = iceMaterial(noise, { light: 0xa6dcee, deep: 0x286d91, glow: 0.09, snow: 0.95, geology: 'glacier' }), old = iceMaterial(noise, { light: 0xd3e8ef, deep: 0x4984a1, glow: 0.06, snow: 1, geology: 'glacier' }), broken = brokenGlacier();
    this.slabs = broken.slabs; this.old = old;
    const show = (g: BufferGeometry, m: Material, shadow = true) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = shadow; this.root.add(o); return o; };
    this.root.add(mountains()); this.walls = [show(broken.stay, old), show(cliffs(), rock)]; show(tunnel(), blue);
    const blocks = rubble(ground), foot = new InstancedMesh(chunk(6), iceMaterial(noise, { light: 0xd0e2e8, deep: 0x5f9cb8, glow: 0.06 }), blocks.length); blocks.forEach((m, n) => foot.setMatrixAt(n, m)); foot.castShadow = foot.receiveShadow = true; this.root.add(foot);

    // Seals and walruses, each turned a little towards the water. In a herd the grown ones lie almost side by side, and a calf stays with a cow.
    let seed = 11; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, seals: Rest[] = [], walruses: Rest[] = [];
    for (const [part, side, count] of SEALS) for (let n = 0; n < count; n++) { const s = part * LENGTH + (n - (count - 1) / 2) * 2.3 + random() * 0.8, p = pointAt(s, side * (bank(s, side).edge + 2.3 + random() * 1.8)), size = 0.9 + random() * 0.35; seals.push({ shape: seals.length % 3, x: p.x, z: p.z, size, turn: Math.atan2(p.tz * side, -p.tx * side) + (random() - 0.5) * 1.9 }); }
    for (const [part, side, herd] of WALRUSES) herd.forEach((shape, n) => { const s = part * LENGTH + (n - (herd.length - 1) / 2) * 2.1 + random() * 0.8, p = pointAt(s, side * (bank(s, side).edge + 2.8 + (n % 2) * 2.6 + random())), size = 0.82 + random() * 0.17; walruses.push({ shape, x: p.x, z: p.z, size, turn: Math.atan2(p.tz * side, -p.tx * side) + (random() - 0.5) * 1.3 }); });
    this.root.add(resting(seals, walruses, ground));

    // Gulls: most of them around the cliffs, where they nest.
    const flights: Flight[] = [];
    for (const [part, side, count, high] of [[0.53, -20, 11, 14], [0.59, -24, 12, 17], [0.33, -16, 5, 17], [0.08, 6, 4, 11], [0.86, -4, 5, 12]] as const) for (let n = 0; n < count; n++) { const p = pointAt(part * LENGTH, side); flights.push({ x: p.x + (random() - 0.5) * 22, z: p.z + (random() - 0.5) * 22, r: 7 + random() * 15, y: high + (random() - 0.5) * 9, speed: (random() < 0.5 ? -1 : 1) * (6 + random() * 3), phase: random() * 6.3 }); }
    this.air = new Air(flights, PACK_ICE, ground); this.root.add(this.air.root);
  }

  update(time: number, eye: Vector3, height: number) { this.air.update(time, eye, height); }
}
