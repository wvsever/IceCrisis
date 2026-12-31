/**
 * Plain stand-ins for the platforms and ships of the platform course, so it can be driven without anything else. The course is on trial: its
 * test build puts another module in the place of this one, see arctic-factory/preview/ice-race.
 */
import { BoxGeometry, Group, InstancedMesh, MeshStandardMaterial, type BufferGeometry, type Matrix4, type Object3D, type Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rod, slab, v } from './kit.ts';
import type { Thing } from './slalom-plan.ts';

export interface Objects {
  /** The same thing at many places. Each looks along +z and floats, or stands in the sea, at a height of 0. */ place(thing: Thing, at: readonly Matrix4[]): Object3D;
  /** Called for every picture, with the place of the camera and the height of the picture in pixels. */ update?(eye: Vector3, tall: number): void;
}
const GREY = 0x8b9093, BLUE = 0x2f4a5e, SAND = 0xb7ae98, YELLOW = 0xb98a1c, RED = 0x9c3020, WHITE = 0xd8d8d2, CEMENT = 0x9b978d;
const leg = (x: number, z: number, r: number, top: number, colour: number) => rod(r, v(x, -12, z), v(x, top, z), colour, 24);
const hull = (long: number, wide: number, high: number, colour: number) => [slab(wide * 2, high + 2, long * 1.6, 0, high / 2 - 1, -long * 0.2, colour), slab(wide * 1.3, high + 2, long * 0.45, 0, high / 2 - 1, long * 0.8, colour), slab(wide * 1.5, high * 1.6, long * 0.5, 0, high * 1.8, -long * 0.3, WHITE)];
const SHAPES: Record<Thing, () => BufferGeometry[]> = {
  gravity: () => [...[[-22, -13], [22, -13], [-22, 13], [22, 13]].map(([x, z]) => leg(x!, z!, 6.2, 27, CEMENT)), slab(80, 7, 55, 0, 29.5, 0, GREY), slab(62, 13, 52, 8, 39.5, 0, SAND), slab(14, 25, 41, -32, 45, 0, WHITE), rod(3, v(9, 46, 0), v(9, 104, 0), RED, 4, 1), rod(1.6, v(-40, 40, -14), v(-91, 87, -20), GREY, 4, 0.7)],
  jackup: () => [...[[0, 17.5], [21, -15.5], [-21, -15.5]].map(([x, z]) => leg(x!, z!, 4.6, 96, GREY)), slab(58, 8, 34, 0, 22, -9, BLUE), slab(30, 8, 26, 0, 22, 16, BLUE), slab(30, 9, 9, 0, 30, 14, WHITE), rod(3, v(0, 26, -18), v(0, 78, -18), RED, 4, 1)],
  wellhead: () => [...[[-6.7, -6.7], [6.7, -6.7], [6.7, 6.7], [-6.7, 6.7]].map(([x, z]) => leg(x!, z!, 0.65, 14, YELLOW)), ...[-6.7, 6.7].flatMap((z) => [rod(0.32, v(-6.7, -3, z), v(6.7, 9.5, z), YELLOW), rod(0.32, v(6.7, -3, z), v(-6.7, 9.5, z), YELLOW), rod(0.32, v(z, -3, -6.7), v(z, 9.5, 6.7), YELLOW), rod(0.32, v(z, -3, 6.7), v(z, 9.5, -6.7), YELLOW)]), slab(19, 0.8, 16, 0, 13, 0, YELLOW), slab(20, 0.8, 17, 0, 20, 0, GREY), slab(8, 5, 7, 0, 22.8, 0, SAND)],
  supply: () => hull(35, 8.7, 6, 0xb0451c), icebreaker: () => hull(54, 11.7, 9, 0x8f2016), trawler: () => hull(21, 5.6, 5, 0x27506b), boat: () => hull(6.2, 2.4, 1.6, 0x2c5d74), rescue: () => hull(10, 3.4, 2.4, 0xc4521a),
  buoy: () => [rod(1.2, v(0, -0.7, 0), v(0, 0.6, 0), RED, 14), rod(0.5, v(0, 0.6, 0), v(0, 3.2, 0), RED, 6, 0.2)],
};
export const openObjects = (): Promise<Objects> => {
  const paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), made = new Map<Thing, BufferGeometry>();
  return Promise.resolve({ place(thing, at) {
    let g = made.get(thing); if (!g) made.set(thing, g = mergeGeometries(SHAPES[thing]()) ?? new BoxGeometry());
    const all = new InstancedMesh(g, paint, at.length), root = new Group(); at.forEach((m, n) => all.setMatrixAt(n, m)); all.castShadow = all.receiveShadow = true; root.add(all); return root;
  } });
};
