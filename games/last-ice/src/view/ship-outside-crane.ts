import { BoxGeometry, CylinderGeometry, Group, Matrix4, MeshStandardMaterial, SphereGeometry, TorusGeometry, type Material } from 'three';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { Spot } from './ship-outside-parts';
import { room, type Paint, type Signs } from './ship-outside-paint';
import type { Stage } from './stage';

const LAY = new Matrix4().makeRotationX(Math.PI / 2), ROLL = new Matrix4().makeRotationZ(Math.PI / 2);
/** Height of the rails that the trolleys hang from. */
const RAIL = 25.45;

/** The gantry crane over the deck: portal, lattice girders, driver's cab, and two trolleys that carry the loads. */
export function crane(stage: Stage, paint: Paint, signs: Signs, b: Batch, trim: Batch) {
  const { yellow, steel, dark, warn, glass } = paint, from = 8.6, to = 47.8;
  for (const x of [-1, 1]) {
    const X = x * 8.5, leg = (y: number, dx: number, dz: number): V3 => [X + dx, y, 9.8 + dz];
    // The leg: a box with corner angles and lacing on it.
    b.box(yellow, [0.52, 16, 0.52], [X, 17, 9.8]);
    for (const dx of [-0.25, 0.25]) for (const dz of [-0.25, 0.25]) b.beam(yellow, leg(9, dx, dz), leg(24.6, dx, dz), 0.09);
    for (let y = 11.2, n = 0; y < 24; y += 0.8, n++) for (const s of [-0.27, 0.27]) { b.beam(yellow, leg(y, n % 2 ? -0.24 : 0.24, s), leg(y + 0.8, n % 2 ? 0.24 : -0.24, s), 0.05, 0.03); b.beam(yellow, leg(y, s, n % 2 ? -0.24 : 0.24), leg(y + 0.8, s, n % 2 ? 0.24 : -0.24), 0.05, 0.03); }
    b.box(steel, [0.8, 0.05, 0.86], [X, 9.025, 9.8]); for (const dx of [-0.34, 0.34]) b.bolts(steel, leg(9.05, dx, -0.36), leg(9.05, dx, 0.36), 4, [0, 1, 0], 0.035);
    trim.ladder(steel, [X + x * 0.27, 9.1, 9.8], 16.2, x * Math.PI / 2, false);
    b.girder(yellow, [X - x * 0.1, 20.2, 9.8], [x * 4.4, 24.7, 9.8], 0.36); b.girder(yellow, [X, 20.8, 9.9], [X, 24.9, 13.6], 0.26); b.beam(yellow, [X, 24.9, 13.6], [x * 1.3, 25.3, 13.6], 0.24, 0.3);
    b.pipe(dark, [leg(9.1, -x * 0.28, 0.2), leg(16, -x * 0.28, 0.2)], 0.025, 0.05, 6);
  }
  // Portal beam with ribs.
  b.box(yellow, [17.6, 0.85, 0.7], [0, 24.95, 9.8]); for (const y of [24.5, 25.4]) b.box(yellow, [17.7, 0.06, 0.95], [0, y, 9.8]); for (let x = -8; x <= 8; x += 1.6) b.box(yellow, [0.04, 0.85, 0.9], [x, 24.95, 9.8]);
  // Two lattice girders side by side, tied together at the top.
  const low = RAIL + 0.1, top = RAIL + 1.55, step = 1.78, bays = Math.round((to - from) / step);
  for (const x of [-1.15, 1.15]) {
    b.beam(yellow, [x, low, from], [x, low, to], 0.2, 0.22).beam(yellow, [x, top, from], [x, top, to], 0.17, 0.17).box(steel, [0.1, 0.09, to - from], [x, RAIL - 0.05, (from + to) / 2]);
    for (let n = 0; n <= bays; n++) { const z = from + n * step; b.beam(yellow, [x, low, z], [x, top, z], 0.1); if (n < bays) b.beam(yellow, [x, n % 2 ? top : low, z], [x, n % 2 ? low : top, z + step], 0.085); b.box(yellow, [0.03, 0.3, 0.36], [x + Math.sign(x) * 0.09, n % 2 ? top - 0.06 : low + 0.08, z]); }
  }
  for (let n = 0; n <= bays; n++) { const z = from + n * step; b.beam(yellow, [-1.15, top, z], [1.15, top, z], 0.09); if (n < bays) b.beam(yellow, [n % 2 ? -1.15 : 1.15, top, z], [n % 2 ? 1.15 : -1.15, top, z + step], 0.06); }
  for (const z of [from, to]) b.box(yellow, [2.6, 0.35, 0.14], [0, low, z]);
  // Walkway with its railing, and the feed cable in loops below it.
  b.box(steel, [0.75, 0.05, to - from], [1.72, low, (from + to) / 2]); trim.railing(yellow, [[2.06, low, from], [2.06, low, to]], 1.05, 1.78);
  for (let n = 0; n < bays; n += 2) b.beam(steel, [1.15, low - 0.05, from + n * step], [2.08, low - 0.05, from + n * step], 0.06);
  for (let z = 14; z < 43; z += 1.7) trim.cable(dark, [1.75, low - 0.1, z], [1.75, low - 0.1, z + 1.7], 0.022, 0.55, 5);
  // The end that stands on the bridge building.
  for (const x of [-1, 1]) for (const z of [46.7, 48.6]) { b.girder(yellow, [x * 2.3, 21, z], [x * 1.2, RAIL, z], 0.26); b.box(steel, [0.6, 0.05, 0.6], [x * 2.3, 21.03, z]); }
  for (const z of [46.7, 48.6]) b.beam(yellow, [-1.8, 23.2, z], [1.8, 23.2, z], 0.16); for (const x of [-1, 1]) b.beam(yellow, [x * 2.25, 21.2, 46.7], [x * 1.3, 25, 48.6], 0.1);
  // The cab.
  const cab = new Spot(b, paint, [3, 23.9, 43.6], Math.PI);
  cab.box(yellow, [1.5, 0.12, 1.9], [0, -1, 0]).box(yellow, [1.5, 0.12, 1.9], [0, 1, 0]).box(yellow, [1.42, 0.75, 1.8], [0, -0.62, 0]).put(glass, room(new BoxGeometry(1.36, 1.2, 1.74), 6), [0, 0.33, 0]).box(dark, [0.1, 0.6, 0.1], [0.5, 1.3, 0]);
  for (const x of [-0.7, 0, 0.7]) for (const z of [-0.88, 0.88]) cab.box(yellow, [0.07, 1.9, 0.07], [x, 0, z]); cab.box(yellow, [0.07, 1.9, 0.07], [0.7, 0, 0]).box(yellow, [0.07, 1.9, 0.07], [-0.7, 0, 0]);
  b.beam(yellow, [2.4, 25.4, 43], [3.3, 24.9, 43], 0.12).beam(yellow, [2.4, 25.4, 44.2], [3.3, 24.9, 44.2], 0.12).beam(yellow, [1.15, low, 43], [2.6, low - 0.05, 43], 0.14).beam(yellow, [1.15, low, 44.2], [2.6, low - 0.05, 44.2], 0.14);
  for (const x of [-1, 1]) new Spot(b, paint, [x * 1.27, RAIL + 0.85, 28], x * Math.PI / 2).put(signs.material, signs.words('SWL 40 T', 0.62, 2.7, '#15181a', 90, '#c9921d'));
  for (const x of [-8.5, 8.5]) b.put(paint.redLight, new SphereGeometry(0.1, 10, 6), new Matrix4().makeTranslation(x, 25.6, 9.8));

  // Trolleys, blocks, spreaders and slings: they never change their height, so each is one piece that runs along the rails with its load.
  const y1 = paint.part(0xd09a1e, true), s1 = paint.part(0x848c90, true), d1 = paint.part(0x202427, true), wire = new MeshStandardMaterial({ color: 0x2b2e30, metalness: 0.6, roughness: 0.55 });
  for (const id of ['load-1', 'load-2']) {
    const load = stage.game.box(id), t = new Batch(1e3), up = load.max[1] + 3.65, g = new Group(), add = (m: Material, r: number, long: number, at: V3, turn: Matrix4) => t.put(m, new CylinderGeometry(r, r, long, 16), new Matrix4().makeTranslation(...at).multiply(turn));
    // The batch keeps apart what lies on either side of zero; this offset keeps the trolley in one piece.
    const O = 500, at = (x: number, y: number, z: number): V3 => [O + x, y, O + z], drum = RAIL - 0.55;
    for (const x of [-1.15, 1.15]) { t.box(y1, [0.16, 0.34, 2.8], at(x, RAIL - 0.42, 0)); for (const z of [-1.1, 1.1]) add(s1, 0.17, 0.09, at(x + 0.12 * Math.sign(x), RAIL - 0.02, z), ROLL); }
    for (const z of [-1.3, 0, 1.3]) t.box(y1, [2.3, 0.26, 0.18], at(0, RAIL - 0.45, z));
    add(s1, 0.3, 1.5, at(-0.1, drum - 0.05, 0.65), ROLL); for (const x of [-0.86, 0.66]) add(y1, 0.42, 0.06, at(x, drum - 0.05, 0.65), ROLL); add(d1, 0.2, 0.55, at(0.95, drum, -0.6), LAY); t.box(d1, [0.5, 0.5, 0.45], at(0.95, drum - 0.05, 0.05)); t.box(s1, [0.7, 0.5, 0.6], at(-0.7, drum - 0.1, -0.65));
    // Block with sheaves, hook and spreader.
    for (const x of [-0.17, 0.17]) for (const z of [-0.13, 0.13]) t.rod(wire, at(x, up + 1.4, z), at(x * 1.6, drum, z + 0.4), 0.018, 5);
    for (const x of [-0.24, 0, 0.24]) t.box(y1, [0.05, 0.85, 0.55], at(x, up + 1.25, 0)); for (const x of [-0.12, 0.12]) add(s1, 0.25, 0.12, at(x, up + 1.4, 0), ROLL); t.box(d1, [0.36, 0.2, 0.5], at(0, up + 0.85, 0));
    t.put(s1, new TorusGeometry(0.16, 0.055, 8, 16, 4.6), new Matrix4().makeTranslation(...at(0, up + 0.5, 0)).multiply(new Matrix4().makeRotationZ(-2.5))).rod(s1, at(0, up + 0.65, 0), at(0, up + 0.85, 0), 0.06, 8);
    for (const x of [-1.85, 1.85]) { t.girder(y1, at(x, up, -1.9), at(x, up, 1.9), 0.2); for (const z of [-1.85, 1.85]) { t.rod(wire, at(0, up + 0.42, 0), at(x, up + 0.06, z), 0.022, 5).rod(wire, at(x, up - 0.05, z), at(x, load.max[1] + 0.12, z), 0.022, 5).box(d1, [0.17, 0.17, 0.17], at(x, load.max[1] + 0.03, z)).rod(s1, at(x, up - 0.1, z), at(x, up - 0.4, z), 0.045, 6); } }
    for (const z of [-1.9, 0, 1.9]) t.girder(y1, at(-1.85, up, z), at(1.85, up, z), 0.2);
    t.put(warn, new CylinderGeometry(0.08, 0.1, 0.18, 10), new Matrix4().makeTranslation(...at(1.15, RAIL - 0.7, 1.5)));
    const mesh = t.build(); mesh.position.set(-O, 0, -O); g.add(mesh); g.position.x = (load.min[0] + load.max[0]) / 2; stage.scene.add(g);
    stage.each(() => { g.position.z = (load.min[2] + load.max[2]) / 2; });
  }
}
