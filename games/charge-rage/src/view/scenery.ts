/**
 * What stands round the yard. A development build takes the office, the chargers and all else from the Arctic Factory; here the chargers only change when they are struck.
 * An ordinary build may not hold that, so it gets the plain shapes below: the same places and sizes, without the detail.
 */
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, LatheGeometry, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, SphereGeometry, Vector2, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Landscape } from '../../../../arctic-engine/land/landscape.ts';
import type { State } from '../sim/run.ts';
import { CRATE, TABLE } from '../sim/meal.ts';
import { CHARGERS, EGG, LEVEL, level, PAVING, type Body, type Yard } from '../sim/yard.ts';

/** Names in the scene of the Arctic Factory. */
export const PIECES = { chargers: CHARGERS.map((_, n) => `charger-${n + 1}`), leaning: 'spare-charger-hit', down: 'spare-charger-broken' } as const;
/** Lamps of the yard: where their light hangs. */
export const LAMPS = [[-15, -26.6], [15, -26.6], [-32.7, 8], [32.7, 9]] as const, LAMP_HIGH = 4.3;
const RAD = Math.PI / 180;

interface Post { /** How high its foot is. */ foot: number; up: Object3D; leaning: Object3D; down: Object3D; state: State; /** Radians that it still has to go. */ falls: number; way: number }
export class Chargers {
  readonly root = new Group(); private readonly posts: Post[] = [];
  constructor(yard: Yard, land: Landscape | null) {
    const pieces = land?.pieces, spare = (id: string) => { const g = pieces!.get(id)!; g.visible = false; return g; }, hit = pieces && spare(PIECES.leaning), broken = pieces && spare(PIECES.down);
    yard.chargers.forEach((b, n) => {
      const [, , yaw] = CHARGERS[n]!, foot = level(b.x, b.z), up = pieces ? pieces.get(PIECES.chargers[n]!)! : plain('up'), leaning = new Group(), down = new Group();
      // Copies of the spares, whose own place in the scene is taken out.
      const own = (from: Group | undefined, to: Group, other: 'leaning' | 'down') => { if (!from) { to.add(plain(other)); return; } const c = from.clone(true); c.visible = true; const inner = new Group(); inner.add(c); const at = SPARE[other]; c.position.x -= at[0]; c.position.y -= LEVEL; c.position.z -= at[1]; to.add(inner); };
      own(hit, leaning, 'leaning'); own(broken, down, 'down'); for (const g of [leaning, down]) { g.position.set(b.x, foot, b.z); g.rotation.y = yaw * RAD; g.visible = false; this.root.add(g); }
      if (!pieces) { up.position.set(b.x, foot, b.z); up.rotation.y = yaw * RAD; this.root.add(up); } this.posts.push({ foot, up, leaning, down, state: 'up', falls: 0, way: 0 });
    });
  }
  /** `way`: where the truck went when it struck, so that what breaks lies that way. */
  set(n: number, state: State, way: number) {
    const p = this.posts[n]!; if (p.state === state) return; p.state = state; p.way = way; p.falls = state === 'up' ? 0 : 1; p.up.visible = state === 'up'; p.leaning.visible = state === 'leaning'; p.down.visible = state === 'down'; if (state !== 'up') (state === 'down' ? p.down : p.leaning).rotation.y = way;
  }
  /** What falls comes down in a moment, and bounces once. */
  update(seconds: number) { for (const p of this.posts) { if (!p.falls) continue; p.falls = Math.max(0, p.falls - seconds * 3.2); const t = p.falls, g = p.state === 'down' ? p.down : p.leaning; g.rotation.x = p.state === 'down' ? -0.5 * t * t : -0.1 * t; g.position.y = p.foot + (p.state === 'down' ? Math.abs(Math.sin(t * Math.PI * 1.5)) * 0.35 * t : 0); } }
}
/** Where the spares stand in the scene, seen from the middle of the yard. */
const SPARE = { leaning: [-15, 47], down: [-17, 49] } as const;

// ---- Plain shapes ----
const looks = new Map<number, Material>(), look = (colour: number, rough = 0.8) => { let m = looks.get(colour); if (!m) looks.set(colour, (m = new MeshStandardMaterial({ color: new Color(colour), roughness: rough }))); return m; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => new BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z);
const mesh = (colour: number, parts: BufferGeometry[], rough?: number) => { const m = new Mesh(mergeGeometries(parts.map((g) => { const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); return o; }))!, look(colour, rough)); m.castShadow = m.receiveShadow = true; return m; };
function plain(state: State) {
  const g = new Group(), post = new Group(); if (state !== 'down') g.add(mesh(0x9aa3a8, [box(0.3, 0.05, 0.3, 0, 0.03, 0)]));
  post.add(mesh(0x15181b, [box(0.2, 1.3, 0.16, 0, 0.7, 0)], 0.45), mesh(0x4fe08a, [box(0.12, 0.03, 0.01, 0, 1.18, 0.085)]), mesh(0xffffff, [new SphereGeometry(0.13, 12, 8).scale(1, 0.45, 0.9).translate(0, 1.35, 0) as BufferGeometry])); if (state === 'leaning') post.rotation.x = 0.35; if (state === 'down') { post.rotation.x = Math.PI / 2 - 0.05; post.position.set(0, 0.1, 0.5); } g.add(post); return g;
}
/** A shape that is long along the yard, so that it goes up and down with it. */
const laid = (g: BufferGeometry, up: (x: number, z: number) => number) => { const p = g.getAttribute('position'); for (let n = 0; n < p.count; n++) p.setY(n, p.getY(n) + up(p.getX(n), p.getZ(n))); return g; };
/** The office, its banks, hedges and trees as plain shapes. */
export function stand(yard: Yard): Group {
  const g = new Group(); g.position.y = LEVEL; /** How high the ground lies here, seen from the foot of the office. */ const up = (x: number, z: number) => level(x, z) - LEVEL;
  const flat = new PlaneGeometry(PAVING.x1 - PAVING.x0, PAVING.z1 - PAVING.z0, 62, 44).rotateX(-Math.PI / 2).translate(0, 0.005, (PAVING.z0 + PAVING.z1) / 2) as BufferGeometry, lie = flat.getAttribute('position'); for (let n = 0; n < lie.count; n++) lie.setY(n, 0.005 + up(lie.getX(n), lie.getZ(n))); flat.computeVertexNormals(); const yardFloor = new Mesh(flat, look(0xbfc0bd, 0.9)); yardFloor.receiveShadow = true;
  const z0 = 22, z1 = 38, ridge = 9.4, eave = 7.2, half = 10, back = 33, roof = new BufferGeometry(); // the white floor lies over the back half
  const prism = (a: number, b: number, c: number, d: number, top: number) => new Float32BufferAttribute([-a, eave, b, a, eave, b, a, top, d, -a, eave, b, a, top, d, -a, top, d, a, eave, c, -a, eave, c, -a, top, d, a, eave, c, -a, top, d, a, top, d, a, eave, b, a, eave, c, a, top, d, -a, eave, c, -a, eave, b, -a, top, d], 3);
  roof.setAttribute('position', prism(half, back - 4, z1, (back - 4 + z1) / 2, ridge)); roof.computeVertexNormals();
  g.add(yardFloor, mesh(0x1b1d20, [box(18, 7.6, z1 - z0, 0, 0.8, (z0 + z1) / 2)]), mesh(0xe9ecec, [box(20, 2.7, z1 - back + 4, 0, 5.9, (back - 4 + z1) / 2)]), new Mesh(roof, look(0xf4f7f8)));
  g.add(mesh(0xffb765, [-6.6, -2.4, 1.8, 6].map((x) => box(1.6, 1.4, 0.06, x, 2.6, z0 - 0.01)), 0.3), mesh(0x0d1519, [...[-6.6, -2.4, 1.8, 6].map((x) => box(2.05, 0.56, 0.06, x, 0.5, z0 - 0.01)), box(3.6, 2.1, 0.05, 7.4, 5.8, back - 4.02)], 0.15), mesh(0xa9adaf, [box(0.06, 2.3, 3.3, 9.02, -0.5, 24.1)]));
  const egg = [[0, 0.4], [0.26, 0.46], [0.335, 0.58], [0.366, 0.75], [0.366, 0.88], [0.3, 0.88], [0.28, 0.7], [0, 0.7]] as const, lid = [[0.366, 0], [0.35, 0.2], [0.21, 0.41], [0, 0.47]] as const, turned = (p: readonly (readonly [number, number])[]) => new LatheGeometry(p.map(([x, y]) => new Vector2(x, y)), 24) as BufferGeometry;
  const cooker = mesh(0x1c5a2c, [turned(egg), turned(lid).translate(0.385, 0, 0).rotateZ(1.08).translate(-0.385, 0.89, 0)], 0.25); cooker.position.set(EGG[0], EGG[1] - LEVEL, EGG[2]); (cooker.material as MeshStandardMaterial).side = DoubleSide; g.add(cooker, mesh(0x6a4a30, [-1, 1].map((s) => box(0.4, 0.03, 0.46, EGG[0] + s * 0.6, EGG[1] - LEVEL + 0.78, EGG[2]))));
  g.add(mesh(0x6a5138, [box(TABLE.wide, 0.06, TABLE.deep, TABLE.x, EGG[1] - LEVEL + TABLE.high - 0.03, TABLE.z), ...[-1, 1].flatMap((i) => [-1, 1].map((k) => box(0.07, 0.72, 0.07, TABLE.x + i, EGG[1] - LEVEL + 0.36, TABLE.z + k * 0.42))), box(CRATE.wide, CRATE.high - 0.08, CRATE.deep, CRATE.x, EGG[1] - LEVEL + (CRATE.high - 0.08) / 2, CRATE.z)]));
  const snow: BufferGeometry[] = [], green: BufferGeometry[] = [], steel: BufferGeometry[] = []; for (const b of yard.solid.all as readonly Body[]) { if (b.kind === 'bank') snow.push(laid(new CylinderGeometry(0.55, 1.15, 1, 10, 1).scale(1, 0.95, 1).scale(b.ax > b.az ? b.ax + 0.5 : 1, 1, b.az > b.ax ? b.az + 0.5 : 1).translate(b.x, 0.3, b.z) as BufferGeometry, up)); if (b.kind === 'hedge') { green.push(box(0.95, 1.2, 0.95, b.x, 0.65 + up(b.x, b.z), b.z)); snow.push(box(0.98, 0.14, 0.98, b.x, 1.3 + up(b.x, b.z), b.z)); } }
  for (const [x, z] of LAMPS) steel.push(box(0.1, 4.4, 0.1, x, 2.2 + up(x, z), z)); for (let x = -34; x <= 34; x += 2) steel.push(box(0.06, 1.3, 0.06, x, 0.65 + up(x, -28.2), -28.2)); for (const y of [1.15, 0.25]) steel.push(laid(box(68, 0.05, 0.05, 0, y, -28.2), up));
  const wood: BufferGeometry[] = [], copper: BufferGeometry[] = [], bark: BufferGeometry[] = [];
  // Great copper beeches with a bare grey trunk, and spruces; the same places as in the scene of the Arctic Factory.
  for (const [x, z] of [[13.5, -34], [29.5, -35], [-44, 1.5], [45.5, -14.5], [-27, -37]] as const) { const y = up(x, z); bark.push(new CylinderGeometry(0.42, 0.75, 9, 12).translate(x, y + 4.2, z) as BufferGeometry); for (let n = 0; n < 34; n++) { const a = n * 2.4, k = n / 33, r = 7.4 * Math.sqrt(Math.sin(Math.PI * (0.16 + 0.8 * k))) * (0.45 + 0.55 * ((n * 0.618) % 1)), s = 2.7 - 1.1 * k; copper.push(new IcosahedronGeometry(s, 1).scale(1, 0.7, 1).rotateY(n).translate(x + Math.cos(a) * r, y + 7.5 + k * 13, z + Math.sin(a) * r) as BufferGeometry); } }
  for (const [x, z, h] of [[-13, -36, 15], [-5, -41, 12], [7, -41, 15], [27, -39, 12], [-39, -14, 15], [-40, 11, 12], [41, 14, 15], [19, 50, 12], [-19.5, -43.5, 22], [-3.5, -46, 22], [18.5, -43, 22], [41, -30.5, 22], [-43.5, -27, 22], [-46, 15.5, 22], [49, -5, 22]] as const) { const foot = up(x, z); wood.push(new CylinderGeometry(0.15, 0.2, 1, 8).translate(x, foot + 0.5, z) as BufferGeometry); for (let n = 0; n < 5; n++) { const r = h * 0.23 * (1 - n / 6), y = foot + 0.8 + (h * n) / 6; green.push(new ConeGeometry(r, h * 0.26, 12).translate(x, y + h * 0.13, z) as BufferGeometry); snow.push(new ConeGeometry(r * 0.8, h * 0.2, 12).translate(x, y + h * 0.165, z) as BufferGeometry); } }
  g.add(mesh(0xeef3f6, snow), mesh(0x1f3524, green), mesh(0x4b5358, steel, 0.5), mesh(0x3a2c22, wood), mesh(0x8b8780, bark), mesh(0x4a221e, copper)); return g;
}
