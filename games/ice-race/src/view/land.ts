/** What lies around the course: mountains, and a landmark for each part of the lap, so you know where you are. Nothing here can be hit. */
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Mesh, Vector3, type Material, type Object3D, type Texture } from 'three';
import { PACK_ICE, bank, LENGTH, nearest, pointAt } from '../sim/pack-ice.ts';
import type { Slab } from './collapse.ts';
import { brokenGlacier, GLACIER, rubble, TUNNEL, tunnel } from './glacier.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { rockSurface } from '../../../../arctic-engine/land/rocks.ts';
import { chunk } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { cliffs } from './cliffs.ts';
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

/** Joins rows of points. The front is on the right of someone who walks along the rows, or on the left with `turned`. */
export function surface(at: number[], wide: number, long: number, flat: boolean, turned = false) {
  const index: number[] = [];
  for (let i = 0; i < long; i++) for (let j = 0; j < wide; j++) { const a = i * (wide + 1) + j, b = a + wide + 1; index.push(...(turned ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); }
  let g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index);
  if (flat) g = g.toNonIndexed();
  g.computeVertexNormals(); return g;
}

export class Land {
  readonly root = new Group();
  /** The glacier and the cliffs, from which ice falls. */
  readonly walls: Mesh[];
  readonly slabs: Slab[]; /** Old ice of the glacier. */ readonly old: Material;
  private readonly air: Air;

  constructor(noise: Texture, ground: (x: number, z: number) => number, mountains: Ground['mountains'], wall: Object3D) {
    const rock = iceMaterial(noise, { light: 0x72777d, deep: 0x26292d, glow: 0, rough: 0.65, snow: 1, geology: rockSurface, bands: 0.25 });
    const blue = iceMaterial(noise, { light: 0xa6dcee, deep: 0x286d91, glow: 0.09, snow: 0.95, geology: 'glacier' }), old = iceMaterial(noise, { light: 0xd3e8ef, deep: 0x4984a1, glow: 0.06, snow: 1, geology: 'glacier' }), broken = brokenGlacier(wall);
    this.slabs = broken.slabs; this.old = old;
    const show = (g: BufferGeometry, m: Material, shadow = true) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = shadow; this.root.add(o); return o; };
    this.root.add(mountains()); this.walls = [show(broken.stay, old), show(cliffs(CLIFFS), rock)]; show(tunnel(), blue);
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
