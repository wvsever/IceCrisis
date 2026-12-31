/** The houses of the harbour, made in code. Each looks along +z and stands on the ground, or floats, at a height of 0. */
import { BufferGeometry, ConeGeometry, Group, InstancedMesh, MeshStandardMaterial, Vector3, type Material, type Matrix4, type Object3D, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boards, box, house, paint, pole } from './coast.ts';
import type { Thing } from './harbour-plan.ts';

export interface Objects {
  /** The same thing at many places. */
  place(thing: Thing, at: readonly Matrix4[]): Object3D;
  /** Called for every picture, with the place of the camera and the height of the picture in pixels. */
  update?(eye: Vector3, tall: number): void;
}

interface Parts { /** With boards. */ walls?: BufferGeometry[]; rest?: BufferGeometry[]; glass?: BufferGeometry[] }
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const WOOD = 0x6d5a45;

const home = (w: number, d: number, h: number, colour: number): Parts => { const { walls, rest, glass } = house(w, d, h, colour); return { walls, rest, glass }; };
function church(): Parts {
  const nave = home(6.4, 11, 4.2, 0xe0ddd2), turn = (g: BufferGeometry) => g.rotateY(Math.PI / 2).translate(0, 0, -2.4); for (const g of [...nave.walls!, ...nave.rest!, ...nave.glass!]) turn(g);
  const tower = house(3.4, 3.4, 8.6, 0xe0ddd2).walls[0]!.translate(0, 0, 6);
  nave.walls!.push(tower); nave.rest!.push(paint(new ConeGeometry(2.7, 7, 4).rotateY(Math.PI / 4).translate(0, 12.1, 6), 0x2f3338), box(1.3, 2.4, 0.16, 0, 1.2, 7.74, 0x6b2a20), box(0.09, 1.5, 0.09, 0, 16.2, 6, 0x2c2f33), box(0.7, 0.09, 0.09, 0, 16.4, 6, 0x2c2f33)); return nave;
}
function boathouse(): Parts { const p = home(8, 5.4, 2.7, 0x7c231c); for (const g of [...p.walls!, ...p.rest!, ...p.glass!]) g.rotateY(Math.PI / 2); p.rest!.push(box(2.8, 2.5, 0.12, 0, 1.25, 4.06, 0x3c3126)); for (const x of [-0.8, 0.8]) p.rest!.push(pole(0.11, v(x, 0.15, 4), v(x, -1.6, 9.5), WOOD)); return p; }

/** What each thing is made of. The rest of the harbour is in harbour-gear.ts. */
const MAKE: Partial<Record<Thing, () => Parts>> = {
  'house-red': () => home(8, 6.4, 3, 0x7c231c), 'house-blue': () => home(8, 6, 3, 0x35566e), 'house-yellow': () => home(7.6, 6.4, 3.2, 0xa87630), 'house-green': () => home(8, 7, 3, 0x3f5a47),
  'house-large': () => home(15, 8, 5, 0x7c231c), farmhouse: () => home(10, 7.6, 4.6, 0xe0ddd2), cabin: () => home(5.4, 7, 2.8, 0x7c231c), church, hut: () => home(4.4, 4, 2.2, 0x4a3b2c), boathouse,
};

export function openObjects(noise: Texture): Promise<Objects> {
  const wood = new MeshStandardMaterial({ vertexColors: true, map: boards(noise), roughness: 0.85 }), plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: 2 }), glass = new MeshStandardMaterial({ color: 0x3a2f22, emissive: 0xffb75e, emissiveIntensity: 0.75, roughness: 0.2 });
  const bare = (list: BufferGeometry[], boarded: boolean) => mergeGeometries(list.map((g) => { const f = g.index ? g.toNonIndexed() : g; if (!boarded) f.deleteAttribute('uv'); return f; }))!;
  return Promise.resolve({
    place(thing, at) {
      const root = new Group(), { walls, rest, glass: panes } = MAKE[thing]!();
      for (const [list, m, boarded] of [[walls, wood, true], [rest, plain, false], [panes, glass, false]] as [BufferGeometry[] | undefined, Material, boolean][]) if (list?.length) { const o = new InstancedMesh(bare(list, boarded), m, at.length); at.forEach((p, n) => o.setMatrixAt(n, p)); o.castShadow = o.receiveShadow = true; root.add(o); }
      return root;
    },
  });
}
