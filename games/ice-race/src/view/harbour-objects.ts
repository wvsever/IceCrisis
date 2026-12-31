/** Everything that stands in the harbour, made in code. Each thing looks along +z and stands on the ground, or floats, at a height of 0. */
import { BufferGeometry, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial, Vector3, type Material, type Matrix4, type Object3D, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boards, box, house, paint, pole, ship } from './coast.ts';
import type { Thing } from './harbour-plan.ts';

export interface Objects {
  /** The same thing at many places. */
  place(thing: Thing, at: readonly Matrix4[]): Object3D;
  /** Called for every picture, with the place of the camera and the height of the picture in pixels. */
  update?(eye: Vector3, tall: number): void;
}

interface Parts { /** With boards. */ walls?: BufferGeometry[]; rest?: BufferGeometry[]; glass?: BufferGeometry[] }
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const WOOD = 0x6d5a45, DARK = 0x54452f, STEEL = 0x596167, SNOW = 0xe4ecf2, RUST = 0x7a3b26;
const round = (r: number, h: number, x: number, y: number, z: number, colour: number, r2 = r) => paint(new CylinderGeometry(r2, r, h, 20).translate(x, y + h / 2, z), colour);

const home = (w: number, d: number, h: number, colour: number): Parts => { const { walls, rest, glass } = house(w, d, h, colour); return { walls, rest, glass }; };
function church(): Parts {
  const nave = home(6.4, 11, 4.2, 0xe0ddd2), turn = (g: BufferGeometry) => g.rotateY(Math.PI / 2).translate(0, 0, -2.4); for (const g of [...nave.walls!, ...nave.rest!, ...nave.glass!]) turn(g);
  const tower = house(3.4, 3.4, 8.6, 0xe0ddd2).walls[0]!.translate(0, 0, 6);
  nave.walls!.push(tower); nave.rest!.push(paint(new ConeGeometry(2.7, 7, 4).rotateY(Math.PI / 4).translate(0, 12.1, 6), 0x2f3338), box(1.3, 2.4, 0.16, 0, 1.2, 7.74, 0x6b2a20), box(0.09, 1.5, 0.09, 0, 16.2, 6, 0x2c2f33), box(0.7, 0.09, 0.09, 0, 16.4, 6, 0x2c2f33)); return nave;
}
function boathouse(): Parts { const p = home(8, 5.4, 2.7, 0x7c231c); for (const g of [...p.walls!, ...p.rest!, ...p.glass!]) g.rotateY(Math.PI / 2); p.rest!.push(box(2.8, 2.5, 0.12, 0, 1.25, 4.06, 0x3c3126)); for (const x of [-0.8, 0.8]) p.rest!.push(pole(0.11, v(x, 0.15, 4), v(x, -1.6, 9.5), WOOD)); return p; }
/** A steel box with ribs, 6 metres long along z. */
function container(x: number, y: number, z: number, colour: number) {
  const g = [box(2.4, 2.5, 6, x, y + 1.3, z, colour), box(2.44, 0.12, 6.04, x, y + 2.56, z, STEEL), box(2.44, 0.14, 6.04, x, y + 0.08, z, STEEL), box(2.2, 0.06, 5.8, x, y + 2.65, z, SNOW)];
  for (const k of [-1, 1]) { for (let n = 0; n < 14; n++) g.push(box(0.05, 2.2, 0.16, x + k * 1.21, y + 1.3, z - 2.7 + n * 0.415, colour)); for (const e of [-0.75, -0.3, 0.3, 0.75]) g.push(pole(0.025, v(x + e, y + 0.2, z + k * 3.03), v(x + e, y + 2.45, z + k * 3.03), 0xb8bcbd)); }
  return g;
}
/** Boards on posts: `wide` along x and from z0 to z1, with the deck two metres above the sea. */
function deck(wide: number, z0: number, z1: number) {
  const g: BufferGeometry[] = [], n = Math.round((z1 - z0) / 0.34);
  for (let k = 0; k < n; k++) g.push(box(wide, 0.1, 0.3, 0, 1.75 + (k % 3) * 0.008, z0 + (k + 0.5) * 0.34, k % 2 ? 0x7a664e : 0x6b5843));
  const across = Math.max(2, Math.round(wide / 3)), along = Math.max(2, Math.round((z1 - z0) / 3));
  for (let i = 0; i < across; i++) { const x = (i / (across - 1) - 0.5) * (wide - 0.4); g.push(box(0.2, 0.26, z1 - z0, x, 1.55, (z0 + z1) / 2, DARK)); for (let j = 0; j < along; j++) g.push(pole(0.15, v(x, -3, z0 + 0.3 + (j / (along - 1)) * (z1 - z0 - 0.6)), v(x, 1.72, z0 + 0.3 + (j / (along - 1)) * (z1 - z0 - 0.6)), DARK)); }
  return g;
}
function jetty(): Parts {
  const g = [...deck(4, -12.2, 7), ...deck(12.6, 7, 12.3)];
  for (const x of [-5.9, -2, 2, 5.9]) g.push(pole(0.13, v(x, 1.7, 12), v(x, 2.3, 12), 0x363b3e, 0.18));
  for (const x of [-6.2, 6.2]) g.push(pole(0.16, v(x, -3, 12), v(x, 3.4, 12), DARK), round(0.2, 0.2, x, 3.4, 12, SNOW)); return { rest: g };
}
function pier(): Parts {
  const g = [box(9.5, 1.2, 30, 0, 1.3, 0.2, 0x7d7c78), box(9.2, 0.05, 29.6, 0, 1.92, 0.2, 0xb9c1c5)];
  for (let n = 0; n < 9; n++) for (const k of [-1, 1]) { g.push(pole(0.4, v(k * 4, -5, -14 + n * 3.6), v(k * 4, 0.8, -14 + n * 3.6), 0x5f5f5c)); if (n % 2) g.push(box(0.35, 1.3, 0.5, k * 4.85, 1, -14 + n * 3.6, 0x1d2022)); }
  for (const k of [-1, 1]) g.push(pole(0.16, v(k * 4.2, 1.9, 14.4), v(k * 4.2, 2.5, 14.4), 0x363b3e, 0.24));
  // A crane at the end.
  g.push(pole(0.45, v(0, 1.9, 9), v(0, 6, 9), 0xb5852a), box(1.5, 1.6, 1.8, 0, 6.4, 9, 0xb5852a), pole(0.16, v(0, 6.8, 9), v(3, 10, 13.5), 0xb5852a, 0.1), pole(0.03, v(3, 10, 13.5), v(3, 5, 13.5), 0x22201f)); return { rest: g };
}
/** A ship, `long` metres over all and `wide` metres across, that lies `deep` metres in the water. */
function vessel(long: number, wide: number, deep: number, colours: [hull: number, house: number, funnel: number]): Parts {
  const s = ship(), size = long / 34.5, across = wide / 7.4, parts = ([[s.hull, colours[0]], [s.pale, colours[1]], [s.funnel, colours[2]]] as const).map(([g, c]) => paint(g, c));
  return { rest: [...parts, s.dark].map((g) => g.scale(across, size, size).translate(0, -deep, 0)) };
}
function buoy(): Parts {
  const g = [round(1.35, 0.9, 0, -0.35, 0, 0xc78a1e, 1.3), round(1.3, 0.12, 0, 0.55, 0, 0xc78a1e, 1.1), round(0.3, 0.35, 0, 3.4, 0, 0x2c2f33)];
  for (let n = 0; n < 4; n++) { const a = (n * Math.PI) / 2 + 0.78, c = Math.cos(a), s = Math.sin(a); g.push(pole(0.05, v(c * 0.9, 0.6, s * 0.9), v(c * 0.35, 3.4, s * 0.35), 0x22262a)); }
  g.push(paint(new ConeGeometry(0.42, 0.75, 12).translate(0, 4.2, 0), 0x22262a), paint(new ConeGeometry(0.42, 0.75, 12).translate(0, 5, 0), 0x22262a)); return { rest: g };
}
function rack(): Parts {
  const g: BufferGeometry[] = [];
  for (let x = -6; x <= 6; x += 3) for (const k of [-1, 1]) g.push(pole(0.08, v(x, -0.8, k * 2.8), v(x, 4.3, k * 0.4), WOOD), pole(0.06, v(x, 2.1, -1.9), v(x, 2.1, 1.9), WOOD));
  for (const [y, z] of [[4.2, 0], [3, 1.1], [3, -1.1], [2.15, 1.7], [2.15, -1.7]] as const) { g.push(pole(0.05, v(-6.3, y, z), v(6.3, y, z), WOOD)); for (let k = 0; k < 34; k++) g.push(box(0.1, 0.5, 0.06, -6 + k * 0.363, y - 0.3, z, k % 3 ? 0xa89a84 : 0x8d7d68)); } return { rest: g };
}
function tank(r: number, h: number, x = 0, z = 0) { const g = [round(r, h, x, 0, z, 0xcfd2cf), paint(new ConeGeometry(r * 1.02, r * 0.2, 28).translate(x, h + r * 0.1, z), SNOW)]; for (let n = 1; n < 4; n++) g.push(round(r * 1.006, 0.08, x, (h * n) / 4, z, 0x8f9695)); for (let n = 0; n < 14; n++) g.push(box(0.5, 0.05, 0.06, x, 0.4 + (n * h) / 14, z + r + 0.12, STEEL)); return g; }
function mast() { const g: BufferGeometry[] = [], H = 32, at = (n: number, y: number) => { const a = (n * Math.PI * 2) / 3, r = 0.9 - (y / H) * 0.6; return v(Math.cos(a) * r, y, Math.sin(a) * r); }; for (let k = 0; k < 16; k++) for (let n = 0; n < 3; n++) { const y = k * 2, c = k % 4 < 2 ? 0x9c2f22 : 0xd9d9d4; g.push(pole(0.06, at(n, y), at(n, y + 2), c), pole(0.03, at(n, y), at(n + 1, y + 2), c)); } for (let n = 0; n < 3; n++) { const a = (n * Math.PI * 2) / 3 + 0.5; g.push(pole(0.02, v(0, 26, 0), v(Math.cos(a) * 8, 0, Math.sin(a) * 5.5), 0x303436)); } g.push(box(2.4, 2.3, 2.8, 0, 1.1, 3.4, 0x7d8a86), box(2.6, 0.2, 3, 0, 2.35, 3.4, SNOW)); return g; }
function skiff() { const g = new IcosahedronGeometry(1, 3), q = g.attributes.position!; for (let n = 0; n < q.count; n++) q.setXYZ(n, q.getX(n) * 0.85 * (1 - (q.getZ(n) * 0.55) ** 2 * 0.6), Math.max(0, q.getY(n)) * 0.6, q.getZ(n) * 2.4); g.computeVertexNormals(); return [paint(g, 0x8f3a28), box(0.08, 0.08, 4.4, 0, 0.59, 0, WOOD)]; }

/** What each thing is made of. */
const MAKE: Record<Thing, () => Parts> = {
  'house-red': () => home(8, 6.4, 3, 0x7c231c), 'house-blue': () => home(8, 6, 3, 0x35566e), 'house-yellow': () => home(7.6, 6.4, 3.2, 0xa87630), 'house-green': () => home(8, 7, 3, 0x3f5a47),
  'house-large': () => home(15, 8, 5, 0x7c231c), farmhouse: () => home(10, 7.6, 4.6, 0xe0ddd2), cabin: () => home(5.4, 7, 2.8, 0x7c231c), church, hut: () => home(4.4, 4, 2.2, 0x4a3b2c), boathouse,
  containers: () => ({ rest: [...container(-1.3, 0, 0, 0x7a2a22), ...container(1.3, 0, 0, 0x2f5a48), ...container(-1.3, 2.7, 0, 0x2c4c78), ...container(1.3, 2.7, 0, 0xb5602a)] }), container: () => ({ rest: container(0, 0, 0, 0x2c4c78) }),
  tank: () => ({ rest: tank(6, 8) }), tanks: () => ({ rest: [...tank(1.3, 3.4, -1.7), ...tank(1.3, 3.4, 1.7)] }), mast: () => ({ rest: mast() }), rack, skiff: () => ({ rest: skiff() }),
  crates: () => ({ rest: [box(1.1, 0.8, 0.9, -1.2, 0.4, 0, 0x3e6f8e), box(1.1, 0.8, 0.9, 0, 0.4, 0.2, 0x9a7b52), box(1, 0.7, 0.8, -0.7, 1.15, 0.1, 0xb0432b), round(0.32, 0.9, 1.2, 0, 0.5, 0x2d5f7d), round(0.32, 0.9, 1.3, 0, -0.4, 0xb0432b)] }),
  flag: () => ({ rest: [pole(0.07, v(0, -1, 0), v(0, 8, 0), 0xd9dcdc, 0.04), box(0.04, 1, 1.5, 0, 7.3, -0.8, 0xa8272b)] }),
  snowmobile: () => ({ rest: [box(0.9, 0.4, 2.2, 0, 0.45, 1.6, 0x9c2a22), box(0.5, 0.3, 1.2, 0, 0.78, 1.1, 0x1c1e20), box(0.4, 0.3, 2, 0, 0.18, 0.9, 0x17191b), box(0.12, 0.05, 1.3, -0.45, 0.05, 2.9, STEEL), box(0.12, 0.05, 1.3, 0.45, 0.05, 2.9, STEEL), box(0.9, 0.25, 2.4, 0, 0.35, -2, WOOD), box(0.7, 0.4, 1.6, 0, 0.65, -2, 0x5d6448)] }),
  jetty, pier, boat: () => vessel(12.5, 5.1, 1.1, [0x2f5a70, 0xe0ddd2, 0x7c231c]), trawler: () => vessel(42, 11, 3.2, [0x23463c, 0xd9d6ca, RUST]), buoy,
};

export function openObjects(noise: Texture): Promise<Objects> {
  const wood = new MeshStandardMaterial({ vertexColors: true, map: boards(noise), roughness: 0.85 }), plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: 2 }), glass = new MeshStandardMaterial({ color: 0x3a2f22, emissive: 0xffb75e, emissiveIntensity: 0.75, roughness: 0.2 });
  const bare = (list: BufferGeometry[], boarded: boolean) => mergeGeometries(list.map((g) => { const f = g.index ? g.toNonIndexed() : g; if (!boarded) f.deleteAttribute('uv'); return f; }))!;
  return Promise.resolve({
    place(thing, at) {
      const root = new Group(), { walls, rest, glass: panes } = MAKE[thing]();
      for (const [list, m, boarded] of [[walls, wood, true], [rest, plain, false], [panes, glass, false]] as [BufferGeometry[] | undefined, Material, boolean][]) if (list?.length) { const o = new InstancedMesh(bare(list, boarded), m, at.length); at.forEach((p, n) => o.setMatrixAt(n, p)); o.castShadow = o.receiveShadow = true; root.add(o); }
      return root;
    },
  });
}
