import { BoxGeometry, CylinderGeometry, Matrix4, PlaneGeometry, SphereGeometry, TorusGeometry } from 'three';
import type { Box, V3 } from '../sim/solid';
import type { PropName } from './assets';
import { freight, snowCap } from './station-container';
import { PAINT, sign, type Kit, type Tone } from './station-steel';
import { flood, handwheel, ring } from './station-tower';

const P = PAINT, S = P.steel.under(1), D = P.dark.under(1);
/** A stain on the snow, flat. `kind`: 0 meltwater, 1 oil and dirt, 2 tracks, 3 rust. */
function stain(kit: Kit, kind: 0 | 1 | 2 | 3, x: number, z: number, wide: number, long: number, turn = 0, y = 2.035) {
  const g = new PlaneGeometry(wide, long).rotateX(-Math.PI / 2), uv = g.attributes.uv!;
  for (let n = 0; n < uv.count; n++) uv.setXY(n, kind + 0.001 + uv.getX(n) * 0.998, kind === 2 ? uv.getY(n) * long : uv.getY(n));
  kit.flat.put(kit.stain, g, new Matrix4().makeRotationY(turn).setPosition(x, y + kind * 0.003, z));
}
/** A hot water main under the snow: steel covers in a shallow trench, with an orange line on them that leads to the drill. She walks over it. */
function duct(kit: Kit, points: [number, number][], y = 2, marks = true) {
  const { solid, fine, flat } = kit;
  for (let n = 0; n + 1 < points.length; n++) {
    const [ax, az] = points[n]!, [bx, bz] = points[n + 1]!, long = Math.hypot(bx - ax, bz - az), turn = Math.atan2(bx - ax, bz - az), count = Math.max(1, Math.round(long / 1.25)), step = long / count;
    for (const p of [solid, fine, flat]) p.at((ax + bx) / 2, y, (az + bz) / 2, turn);
    solid.box(P.dark, [0.86, 0.13, long + 0.6 * (n + 2 < points.length ? 1 : 0)], [0, -0.03, 0.15 * (n + 2 < points.length ? 1 : 0)]);
    for (let k = 0; k < count; k++) {
      const z = -long / 2 + (k + 0.5) * step, bars = k % 3 === 1;
      if (bars) { for (let b = 0; b < 9; b++) fine.box(P.zinc, [0.7, 0.02, 0.03], [0, 0.043, z + (b / 8 - 0.5) * (step - 0.12)]); for (const x of [-0.32, 0.32]) fine.box(P.zinc, [0.03, 0.022, step - 0.06], [x, 0.044, z]); }
      else { fine.box(P.steel, [0.72, 0.02, step - 0.04], [0, 0.044, z]).bolts(P.zinc, [-0.31, 0.052, z - step * 0.38], [0.31, 0.052, z - step * 0.38], 2, [0, 1, 0], 0.02).bolts(P.zinc, [-0.31, 0.052, z + step * 0.38], [0.31, 0.052, z + step * 0.38], 2, [0, 1, 0], 0.02); }
      if (marks && !bars) sign(kit, flat, k % 3 ? 'stripe' : 'arrow', [0, 0.058, z], [0, 1, 0], k % 3 ? step - 0.1 : 0.8, k % 3 ? 0.13 : 0.36, -Math.PI / 2);
    }
    for (const p of [solid, fine, flat]) p.at();
    for (let k = 0; k < long / 2.4; k++) { const t = (k + 0.5) / Math.ceil(long / 2.4); stain(kit, 0, ax + (bx - ax) * t + Math.sin(k * 5 + ax) * 0.3, az + (bz - az) * t + Math.cos(k * 3) * 0.3, 2.5 + Math.sin(k * 7) * 0.6, 3.4, turn + Math.sin(k * 9) * 0.3, y + 0.03); }
  }
}

/** The three mains, from the valves to the ring in the tower. */
export function mains(kit: Kit) {
  const { solid, fine } = kit, r = 0.15, clamp = (at: V3, axis: 'x' | 'y' | 'z', tone: Tone = P.orange) => { const d: V3 = [axis === 'x' ? 0.045 : 0, axis === 'y' ? 0.045 : 0, axis === 'z' ? 0.045 : 0]; fine.rod(tone, [at[0] - d[0], at[1] - d[1], at[2] - d[2]], [at[0] + d[0], at[1] + d[1], at[2] + d[2]], r * 1.22, 14); };
  // West: out of the wall, through the valve, under the covers and up the tower's leg.
  duct(kit, [[-18, 66.75], [-21.9, 66.75]], 2, false); duct(kit, [[-18, 65.2], [-18, 62], [-3.62, 62]]);
  solid.pipe(P.jacket, [[-3.54, 2.02, 61.75], [-3.54, 3.55, 61.75], [-3.28, 4.2, 62], [-2.86, 6.6, 61.7], [-2.45, 6.6, 61.45]], 0.12); for (const y of [2.4, 3.3]) clamp([-3.54, y, 61.75], 'y');
  // North: over the edge of the platform.
  duct(kit, [[0, 80.25], [0, 81.9]], 5, false); duct(kit, [[0, 78.7], [0, 75.2]], 5); duct(kit, [[0, 74.7], [0, 62.62]]);
  solid.pipe(P.jacket, [[0, 5.02, 75.35], [0, 4.9, 74.98], [0, 2, 74.98]], r); for (const y of [4.3, 3.4, 2.5]) clamp([0, y, 74.98], 'y');
  solid.pipe(P.jacket, [[0, 2.02, 62.54], [0, 2.8, 62.54], [2.75, 2.8, 62.54], [2.75, 3.6, 62.54], [2.6, 6.6, 61.9], [2.3, 6.6, 61.45]], 0.12); for (const x of [0.7, 2]) clamp([x, 2.8, 62.54], 'x');
  // Gantry: through the deck, along its belly and across to the tower, high over the floor.
  solid.pipe(P.jacket, [[16, 7.35, 70.85], [16, 6.6, 70.85], [16, 6.6, 71.7], [18.6, 6.6, 71.7]], 0.12).pipe(P.jacket, [[16, 7.35, 69.15], [16, 6.6, 69.15], [16, 6.6, Z0], [2.57, 6.6, Z0]], r);
  for (let z = 67.5; z > 60; z -= 1.7) clamp([16, 6.6, z], 'z'); for (let x = 14.4; x > 3; x -= 1.9) clamp([x, 6.6, Z0], 'x');
  for (const x of [11.4, 8.4, 5.4]) { fine.rod(P.zinc, [x, 6.6 + r, Z0], [x - 0.4, 9.1 - (x - 5) * 0.1, Z0], 0.012, 5); } fine.cable(P.zinc, [13.1, 8.42, Z0], [2.4, 9.35, Z0], 0.018, 0.25);
  sign(kit, kit.flat, 'water', [9.9, 6.6, Z0 - r - 0.012], [0, 0, -1], 0.9, 0.24); sign(kit, kit.flat, 'water', [16 - r - 0.012, 6.6, 64.5], [-1, 0, 0], 0.9, 0.24);
}
const Z0 = 59;

/** The gantry: x 13 to 19, z 46 to 72, top at 7.4. */
export function gantry(kit: Kit, b: Box) {
  const { stage, solid, fine, flat } = kit, [x0, , z0] = b.min, [x1, top, z1] = b.max, mid = (x0 + x1) / 2, long = z1 - z0, bays = 10, step = long / bays;
  const deck = stage.photo('grate', { size: 1.15, paint: 0.85, tint: 0x596165, snow: 0.3, rough: 1.05 }), W = P.yellow.under(1);
  for (let n = 0; n < bays; n++) {
    const z = z0 + n * step; for (const x of [x0, mid]) solid.block(deck, [x + 0.012, top - 0.05, z + 0.012], [x + (x1 - x0) / 2 - 0.012, top, z + step - 0.012]);
    fine.bolts(P.zinc, [x0 + 0.25, top - 0.01, z + 0.1], [x1 - 0.25, top - 0.01, z + 0.1], 6, [0, 1, 0], 0.022);
  }
  solid.block(P.black, [x0 + 0.05, top - 0.075, z0 + 0.02], [x1 - 0.05, top - 0.05, z1 - 0.02]);
  for (const x of [x0 + 0.13, x1 - 0.13]) solid.girder(S, [x, top - 0.24, z0], [x, top - 0.24, z1], 0.37);
  for (let n = 0; n <= bays; n++) { const z = Math.min(z1 - 0.08, Math.max(z0 + 0.08, z0 + n * step)); solid.girder(P.steel, [x0 + 0.1, top - 0.22, z], [x1 - 0.1, top - 0.22, z], 0.26); if (n < bays) solid.beam(P.steel, [x0 + 0.2, top - 0.34, z], [x1 - 0.2, top - 0.34, z + step], 0.06).beam(P.steel, [x1 - 0.2, top - 0.36, z], [x0 + 0.2, top - 0.36, z + step], 0.06); for (const [x, o] of [[x0, -1], [x1, 1]] as const) { fine.box(S, [0.02, 0.3, 0.3], [x - o * 0.045, top - 0.24, z]); fine.bolts(P.zinc, [x - o * 0.036, top - 0.14, z - 0.08], [x - o * 0.036, top - 0.34, z - 0.08], 3, [o, 0, 0], 0.02).bolts(P.zinc, [x - o * 0.036, top - 0.14, z + 0.08], [x - o * 0.036, top - 0.34, z + 0.08], 3, [o, 0, 0], 0.02); } }
  // Kick plates and railings on the long sides, lamps on every third post.
  for (const [x, o] of [[x0 + 0.04, 1], [x1 - 0.04, -1]] as const) {
    solid.block(W, [x - 0.01, top, z0 + 0.05], [x + 0.01, top + 0.13, z1 - 0.05]); solid.railing(W, [[x, top, z0 + 0.12], [x, top, z1 - 0.12]], 1, 1.7);
    for (let n = 0; n < 4; n++) { const z = z0 + 4.4 + n * 6.4; solid.rod(P.zinc, [x, top + 0.9, z], [x, top + 1.3, z], 0.03, 6); fine.put(kit.stage.bulbs, new CylinderGeometry(0.055, 0.055, 0.13, 10), new Matrix4().makeTranslation(x, top + 1.37, z)); fine.rod(P.dark, [x, top + 1.44, z], [x, top + 1.48, z], 0.09, 10); for (let k = 0; k < 4; k++) { const a = k * 1.571; fine.rod(P.dark, [x + Math.cos(a) * 0.075, top + 1.3, z + Math.sin(a) * 0.075], [x + Math.cos(a) * 0.075, top + 1.45, z + Math.sin(a) * 0.075], 0.007, 4); } if (o > 0) stage.lamp([x + 0.4, top + 1.5, z], 0xffd9a8, 4); }
  }
  // Pipes and cable trays in the belly.
  solid.pipe(P.zinc, [[18.2, 6.72, z0 + 0.4], [18.2, 6.72, z1 - 0.4]], 0.07).pipe(P.zinc, [[17.9, 6.74, z0 + 0.4], [17.9, 6.74, z1 - 0.4]], 0.05).pipe(P.dark, [[14.9, 6.74, z0 + 0.6], [14.9, 6.74, 58.4]], 0.09);
  for (const x of [13.75, 14.35]) solid.beam(P.zinc, [x, 6.7, z0 + 0.3], [x, 6.7, z1 - 0.3], 0.02, 0.09); for (let n = 0; n < 24; n++) fine.box(P.zinc, [0.6, 0.015, 0.05], [14.05, 6.67, z0 + 0.7 + n * 1.07]);
  for (let n = 0; n < 5; n++) solid.rod(n % 2 ? P.rubber : P.black, [13.86 + n * 0.1, 6.71, z0 + 0.3], [13.88 + n * 0.095, 6.71, z1 - 0.3], 0.03, 6);
  for (let n = 1; n < bays; n += 2) { const z = z0 + n * step; for (const [a, c] of [[13.7, 14.4], [17.8, 18.35], [15.7, 16.3]] as const) { solid.box(P.dark, [c - a, 0.05, 0.05], [(a + c) / 2, 6.42 + (a < 14 ? 0.2 : 0), z]); for (const x of [a, c]) fine.rod(P.dark, [x, 6.44, z], [x, 7.05, z], 0.012, 5); } }
  for (const z of [51, 57, 63, 69]) fine.box(kit.stage.bulbs, [0.09, 0.05, 1], [15.4, 6.9, z]).box(P.dark, [0.16, 0.05, 1.1], [15.4, 6.95, z]);
  // Knee braces between the legs, all above her head.
  for (const z of [47.3, 70.7]) for (const [a, c] of [[13.8, 15.4], [18.2, 16.6]] as const) solid.girder(S, [a, 5.6, z], [c, 6.85, z], 0.17);
  for (const x of [13.5, 18.5]) for (const [z, o] of [[47.6, 1], [70.4, -1]] as const) solid.girder(S, [x, 5.4, z], [x, 6.85, z + o * 1.7], 0.17);
  sign(kit, flat, 'heart', [x0 - 0.02, top - 0.2, 55.4], [-1, 0, 0], 1.25, 0.34); sign(kit, flat, 'hazard', [mid, top - 0.2, z0 - 0.012], [0, 0, -1], 5.6, 0.3); sign(kit, flat, 'hazard', [mid, top - 0.2, z1 + 0.012], [0, 0, 1], 5.6, 0.3);
}
/** One leg of the gantry: an H column in its box, with a foot plate. */
export function column(kit: Kit, b: Box) {
  const { solid, fine, flat } = kit, x = (b.min[0] + b.max[0]) / 2, z = (b.min[2] + b.max[2]) / 2, [, y0] = b.min, [, y1] = b.max;
  for (const k of [-1, 1]) solid.box(S, [0.6, y1 - y0, 0.05], [x, (y0 + y1) / 2, z + k * 0.275]); solid.box(P.steel, [0.2, y1 - y0, 0.5], [x, (y0 + y1) / 2, z]);
  for (let y = y0 + 1; y < y1; y += 1.3) solid.box(P.steel, [0.56, 0.02, 0.5], [x, y, z]);
  solid.box(S, [0.88, 0.05, 0.88], [x, y0 + 0.025, z]); for (const a of [-1, 1]) for (const c of [-1, 1]) fine.rod(P.zinc, [x + a * 0.37, y0 + 0.04, z + c * 0.37], [x + a * 0.37, y0 + 0.1, z + c * 0.37], 0.03, 6);
  for (const k of [-1, 1]) sign(kit, flat, 'hazard', [x, y0 + 0.75, z + k * 0.303], [0, 0, k], 0.6, 0.3); stain(kit, 3, x, z, 2, 2);
}

/** Everything along the crater walls, the tower's ropes, and what lies flat on the snow. */
export function site(kit: Kit) {
  const { stage, solid, fine } = kit, props = kit.props, prop = (name: PropName, at: V3, turn = 0, scale = 1) => stage.putProp(props, name, at, turn, scale);
  // Ropes that hold the tower against the wind, and the power line.
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { const to: V3 = [x * 22.5, 13.4, 59 + z * 20.5]; solid.cable(P.zinc, [x * 1.35, 21.6, 59 + z * 1.35], to, 0.024, 0.55, 5).cable(P.zinc, [x * 2, 14.2, 59 + z * 2], [to[0], 11, to[2] - z * 1.5], 0.02, 0.4, 5); fine.box(P.rust, [0.3, 0.32, 0.32], to).box(P.rust, [0.3, 0.28, 0.28], [to[0], 11, to[2] - z * 1.5]); }
  // Light masts at the walls.
  for (const [x, z] of [[-21.75, 43.6], [21.75, 57], [-21.75, 64.6], [21.75, 75]] as const) {
    const o = -Math.sign(x); solid.rod(P.zinc.under(1), [x, 2, z], [x, 11.6, z], 0.085, 10, 0.055).box(S, [0.42, 0.05, 0.42], [x, 2.03, z]).beam(P.zinc, [x, 11.3, z - 0.95], [x, 11.3, z + 0.95], 0.07).beam(P.zinc, [x, 9, z], [x - o * 0.9, 9.4, z], 0.05); fine.box(P.green, [0.16, 0.42, 0.3], [x + o * 0.14, 3.5, z]);
    for (const k of [-0.72, -0.24, 0.24, 0.72]) flood(kit, [x + o * 0.12, 11.55, z + k], [o, -0.55, k * 0.4], 0.38);
    solid.cable(P.rubber, [x, 11.1, z], [-o * 2.2, 12.6, 59 + Math.sign(z - 59) * 2], 0.028, 1.5);
  }
  // West wall: a line of boilers' supplies; east wall: spares under the gantry. All within a metre of the ice.
  const drums = (x: number, z: number, count: number, turn: number) => { for (let n = 0; n < count; n++) { const o = -Math.sign(x); prop(n % 4 === 3 ? 'barrel-plastic' : 'barrel-steel', [x + (n % 2) * o * 0.12, 2.12, z + n * 0.62], turn + n * 1.7, 1); } pallet(kit, [Math.sign(x) * 21.6, 2, z + (count - 1) * 0.31], count * 0.62 + 0.3); };
  drums(-21.55, 49.4, 4, 0.3); drums(21.5, 44.4, 5, 1); drums(21.5, 69.6, 3, 2);
  for (const [x, z, t] of [[-21.55, 45.3, 0.05], [21.5, 38.8, 1.5], [21.5, 72.3, 0.1]] as const) { pallet(kit, [x, 2, z], 1.3); prop('crate-wood', [x, 2.13, z], t); prop('crate-wood', [x + 0.03, 2.58, z + 0.05], t + 0.12); if (z < 60) prop('crate-metal', [x, 3.03, z], Math.PI / 2, 0.62); }
  cylinders(kit, -21.6, 39.9, 5); cylinders(kit, 21.6, 61.2, 6);
  for (const [name, x, z] of [['utility-b', -21.6, 60.6], ['utility-a', -21.6, 61.6], ['utility-b', 21.55, 53.4], ['utility-a', 21.6, 79.9]] as const) { prop(name, [x, 2, z], x < 0 ? Math.PI / 2 : -Math.PI / 2, 1.25); }
  prop('rack', [-21.55, 2, 63], Math.PI / 2); prop('jerrycan', [-21.35, 1.67, 48.1], 0.4); prop('jerrycan', [21.6, 1.67, 50.1], 2); prop('propane', [21.45, 2, 41.5], 1, 1.4); for (const [x, z] of [[-21.5, 59.8], [21.5, 52.5]] as const) prop('extinguisher', [x, 2.75, z], x < 0 ? Math.PI / 2 : -Math.PI / 2);
  // Trays and pipes on anchors in the ice, round the whole crater.
  for (const x of [-22, 22]) {
    const o = -Math.sign(x); solid.pipe(P.jacket, [[x, 4.15, 38], [x, 4.15, 81.3], [x + o * 10, 4.15 + 2.6, 81.9]], 0.11).pipe(P.zinc, [[x, 4.55, 37.4], [x, 4.55, 81]], 0.05); for (let n = 0; n < 4; n++) solid.cable(P.rubber, [x + o * 0.05, 4.8, 37.5 + n * 11], [x + o * 0.05, 4.8, 48.5 + n * 11], 0.035, 0.22).cable(P.black, [x + o * 0.02, 4.8, 37.5 + n * 11], [x + o * 0.02, 4.8, 48.5 + n * 11], 0.025, 0.4);
    for (let z = 38.5; z < 81; z += 3.4) { solid.beam(S, [x - o * 0.6, 4, z], [x + o * 0.22, 4, z], 0.07); fine.beam(S, [x - o * 0.6, 3.5, z], [x + o * 0.12, 3.98, z], 0.05).box(S, [0.05, 1.5, 0.08], [x - o * 0.05, 4.4, z]); }
  }
  cable(kit, [[-21.6, 61], [-19.5, 59.6], [-16.4, 58.2], [-14, 61.3], [-9.6, 61.2], [-5, 59.4], [-3.6, 58.6]]); cable(kit, [[-21.6, 60.8], [-18, 57.2], [-14.2, 53], [-8, 56.6], [-3.6, 57.4]]); cable(kit, [[21.5, 53.3], [18.6, 52.2], [12, 55.5], [7, 54.2], [3.6, 57.2]]); cable(kit, [[21.5, 53.6], [17, 56.4], [11, 57.8], [6, 57], [3.6, 58.2]]);
  // Trampled, oily and wet snow.
  stain(kit, 0, 0, 59, 12.5, 12.5, 0.4); stain(kit, 0, 0, 54, 9, 5, 0.1); stain(kit, 0, 4, 63, 6, 5, 0.6); stain(kit, 1, -2.6, 53.8, 4, 2.4, 0.5); stain(kit, 1, 4.6, 56.5, 3, 5, 0.1); stain(kit, 1, -5, 60, 3, 5, 0.3); stain(kit, 1, 16, 60, 5, 9, 0.1); stain(kit, 0, 16, 53, 6, 4, 0.2); stain(kit, 0, 16, 65, 5, 4, 1.2); stain(kit, 1, -20.6, 50, 2.6, 6); stain(kit, 1, 20.5, 45, 2.6, 7); stain(kit, 3, -11.7, 53, 3, 3); stain(kit, 3, 13, 40.4, 6, 2); stain(kit, 1, -9.3, 57, 2.4, 6, 0.2); stain(kit, 1, 20.6, 70, 2.4, 4);
  for (const [x, z, long, turn] of [[-1.2, 42, 13, 0.06], [-6.2, 49.6, 9, -1.05], [-11.6, 49.2, 9, -1.8], [-18.2, 43.2, 6, 0.1], [6, 47.2, 13, 0.75], [10.4, 57, 9, 0.02], [9.8, 70.5, 12, -0.1], [-10.4, 71.6, 13, 1.45], [-9.6, 63.6, 7, 0.3]] as const) stain(kit, 2, x, z, 2.5, long, turn);
  for (const z of [37.2, 79]) stage.lamp([z > 50 ? 7 : 2, z > 50 ? 7 : 5, z], 0xffd2a0, 3);
}
function pallet(kit: Kit, at: V3, long: number) { const { solid } = kit; for (let n = -2; n <= 2; n++) solid.box(P.wood, [0.17, 0.022, long], [at[0] + n * 0.2, at[1] + 0.12, at[2]]); for (const k of [-1, 0, 1]) solid.box(P.wood, [0.95, 0.09, 0.1], [at[0], at[1] + 0.06, at[2] + k * (long / 2 - 0.08)]); }
/** Gas bottles in a rack against the wall. */
function cylinders(kit: Kit, x: number, z: number, count: number) {
  const { solid, fine } = kit, long = count * 0.29, o = -Math.sign(x);
  for (let n = 0; n < count; n++) { const at = z + (n - (count - 1) / 2) * 0.29, tone = [P.blue, P.white, P.rust][n % 3]!; solid.rod(tone, [x, 2.08, at], [x, 3.45, at], 0.12, 12).put(tone, new SphereGeometry(0.12, 12, 6, 0, 7, 0, 1.6), new Matrix4().makeTranslation(x, 3.45, at)); fine.rod(P.brass, [x, 3.55, at], [x, 3.72, at], 0.03, 6); }
  for (const y of [2.5, 3.2]) solid.box(P.yellow, [0.03, 0.05, long + 0.1], [x + o * 0.14, y, z]); for (const k of [-1, 1]) solid.box(P.yellow, [0.36, 1.5, 0.04], [x, 2.75, z + k * (long / 2 + 0.05)]); solid.box(S, [0.4, 0.06, long + 0.14], [x, 2.05, z]);
}
/** A thick power cable that lies on the snow. */
function cable(kit: Kit, points: [number, number][]) { kit.solid.pipe(P.rubber, points.map(([x, z]): V3 => [x, 2.02, z]), 0.032, 1.6, 6); }

/** What stands in the boxes `site-...`, if the level has them. */
export function extra(kit: Kit, b: Box): boolean {
  const { stage, solid, fine, flat } = kit, [x0, y0, z0] = b.min, [x1, y1, z1] = b.max, x = (x0 + x1) / 2, y = (y0 + y1) / 2, z = (z0 + z1) / 2, w = x1 - x0, h = y1 - y0, l = z1 - z0, name = b.id!.replace(/-\d+$/, '');
  const all = [solid, fine, flat], from = (turn = 0) => all.forEach((p) => p.at(x, y0, z, turn)), done = () => { all.forEach((p) => p.at()); return true; };
  if (name === 'site-boiler') { // A boiler house in a white container, with stacks and louvres.
    all.forEach((p) => p.at(x, y, z)); freight(kit, solid, fine, flat, [w, h, l], 2, { open: true, color: 2, blank: true }); from();
    for (const k of [-1.3, 0.5]) { sign(kit, flat, 'louvre', [w / 2 + 0.012, h * 0.55, k * 1.15], [1, 0, 0], 1.3); solid.rod(D, [-w * 0.2, h - 0.05, k], [-w * 0.2, h + 2.3, k], 0.2, 14).rod(P.zinc, [-w * 0.2, h + 0.1, k], [-w * 0.2, h + 1.7, k], 0.24, 14).put(D, new CylinderGeometry(0.02, 0.34, 0.2, 14), new Matrix4().makeTranslation(-w * 0.2, h + 2.5, k)); }
    sign(kit, flat, 'unit', [w / 2 + 0.014, h * 0.8, 1.9], [1, 0, 0], 1.2); solid.pipe(P.jacket, [[w / 2 + 0.05, 0.4, l * 0.32], [w / 2 + 0.05, 0.4, l / 2 - 0.1]], 0.09); stain(kit, 1, x1 + 0.6, z, 2.6, l + 2); stain(kit, 0, x1 + 0.8, z1, 3, 4);
    stage.each(({ eye, effects }) => { if (!stage.game.powerOff && Math.random() < 0.08 && Math.hypot(eye.x - x, eye.z - z) < 50) effects.mist([x - w * 0.2, y1 + 2.7, z + (Math.random() < 0.5 ? -1.3 : 0.5)]); });
    return done();
  }
  if (name === 'site-tank') { // Diesel in a lying tank with a ladder and a hatch.
    from(); const r = Math.min(w / 2 - 0.02, h / 2 - 0.12), top = h - 0.03 - r;
    solid.rod(P.white.under(1), [0, top, -l / 2 + 0.28], [0, top, l / 2 - 0.28], r, 32); for (const k of [-1, 1]) solid.put(P.white.under(1), new SphereGeometry(r, 32, 12, 0, Math.PI).scale(1, 1, 0.26), new Matrix4().makeRotationY(k > 0 ? 0 : Math.PI).setPosition(0, top, k * (l / 2 - 0.28)));
    for (const k of [-0.33, 0, 0.33]) { solid.box(D, [w - 0.1, 0.62, 0.22], [0, 0.31, k * l]); solid.put(P.steel, new CylinderGeometry(r + 0.012, r + 0.012, 0.09, 32, 1, true).rotateX(Math.PI / 2), new Matrix4().makeTranslation(0, top, k * l)); }
    solid.box(D, [w, 0.12, l], [0, 0.06, 0]).rod(P.steel, [0, h - 0.1, 0.6], [0, h, 0.6], 0.3, 18); handwheel(fine, [0, h + 0.06, 0.6], [0, 1, 0], 0.17); solid.ladder(P.yellow, [r + 0.02, 0.1, -1.2], h - 0.4, Math.PI / 2);
    sign(kit, flat, 'fuel', [w / 2 + 0.004, top, 1.1], [1, 0, 0], 1.7, 0.42); solid.pipe(P.red, [[r * 0.8, 0.5, l / 2 - 0.4], [w / 2 - 0.1, 0.3, l / 2 - 0.4], [w / 2 - 0.1, 0.3, -l / 2 + 0.2]], 0.05); stain(kit, 1, x1, z, 3, l + 1.5);
    return done();
  }
  if (name === 'site-pumps') { // Two pumps and their motors in a steel frame with a roof of grating.
    from(); solid.box(D, [w, 0.2, l], [0, 0.1, 0]).box(stage.photo('grate', { size: 1, paint: 0.8, tint: 0x4d5457, snow: 0.6 }), [w, 0.06, l], [0, h - 0.03, 0]); for (const a of [-1, 1]) { for (const c of [-1, 0, 1]) solid.box(P.yellow.under(1), [0.1, h, 0.1], [a * (w / 2 - 0.05), h / 2, c * (l / 2 - 0.05)]); solid.box(P.yellow.under(1), [0.1, 0.12, l], [a * (w / 2 - 0.05), h - 0.1, 0]).box(P.yellow, [w, 0.12, 0.1], [0, h - 0.1, a * (l / 2 - 0.05)]); }
    for (const c of [-1, 1]) { const m = c * l * 0.24; solid.rod(P.blue, [-0.95, 0.62, m], [0.05, 0.62, m], 0.32, 18).rod(P.dark, [-1.08, 0.62, m], [-0.95, 0.62, m], 0.29, 18).rod(P.zinc, [0.05, 0.62, m], [0.45, 0.62, m], 0.07, 10).rod(P.red, [0.42, 0.62, m], [0.78, 0.62, m], 0.4, 22).box(P.dark, [1.9, 0.14, 0.6], [-0.1, 0.27, m]).box(P.blue, [0.34, 0.2, 0.3], [-0.45, 0.98, m]); for (let n = 0; n < 9; n++) fine.put(P.blue, new TorusGeometry(0.325, 0.013, 4, 18).rotateY(Math.PI / 2), new Matrix4().makeTranslation(-0.88 + n * 0.1, 0.62, m)); solid.pipe(P.jacket, [[0.6, 0.95, m], [0.6, h - 0.28, m], [1.02, h - 0.28, m], [1.02, h - 0.28, c * 0.2]], 0.1).pipe(P.jacket, [[0.78, 0.6, m], [1.15, 0.6, m], [1.15, 0.3, m], [1.15, 0.3, c * (l / 2 - 0.1)]], 0.11); handwheel(fine, [0.6, 0.98, m + 0.22 * c], [0, 0, c], 0.13); }
    sign(kit, flat, 'keepout', [-w / 2 - 0.01, h * 0.55, 0], [-1, 0, 0], 0.7); solid.box(P.white, [0.03, 0.6, 0.86], [-w / 2 + 0.01, h * 0.55, 0]); sign(kit, flat, 'hazard', [0, h - 0.1, -l / 2 - 0.008], [0, 0, -1], w - 0.2, 0.11); stain(kit, 0, x, z, w + 3, l + 3); stain(kit, 1, x0, z0, 3, 3);
    return done();
  }
  if (name === 'site-crates') { // Freight under a tarpaulin, tied down.
    from(); solid.box(P.wood, [w - 0.1, 0.12, l - 0.1], [0, 0.06, 0]); const g = new BoxGeometry(w - 0.03, h - 0.16, l - 0.03, 18, 8, 18), p = g.attributes.position!;
    // Moved by place alone, so that the sides stay sewn to the top.
    for (let n = 0; n < p.count; n++) { const a = p.getX(n), c = p.getZ(n), v = p.getY(n) / (h - 0.16) + 0.5, side = (t: number, half: number) => Math.min(1, Math.max(0, (Math.abs(t) / half - 0.7) / 0.3)), ex = side(a, w / 2), ez = side(c, l / 2), fold = Math.abs(Math.sin(a * 7 + c * 6 + v * 2)) * 0.06 * (1.1 - v) + 0.05 * v; p.setXYZ(n, a - Math.sign(a) * ex * fold, p.getY(n) - v * (0.015 + 0.012 * Math.sin(a * 4) * Math.sin(c * 5) + 0.05 * Math.max(ex, ez) ** 4), c - Math.sign(c) * ez * fold); }
    g.computeVertexNormals(); solid.put(P.canvas.under(1), g, new Matrix4().makeTranslation(0, h / 2 + 0.08, 0)); for (const k of [-0.27, 0.27]) for (const c of [0, 1]) { const e = c ? l : w, q = (a: number, v: number): V3 => (c ? [k * w, v, a] : [a, v, k * l]); solid.beam(P.orange, q(-e / 2 + 0.02, h - 0.02), q(e / 2 - 0.02, h - 0.02), 0.05, 0.012).beam(P.orange, q(-e / 2 + 0.03, h - 0.03), q(-e / 2 - 0.005, 0.1), 0.05, 0.012).beam(P.orange, q(e / 2 - 0.03, h - 0.03), q(e / 2 + 0.005, 0.1), 0.05, 0.012); }
    return done();
  }
  if (name === 'site-reel') { // Cable reels, lying flat.
    for (const k of [-1, 1]) { const at = z + k * l / 4, r = Math.min(w, l / 2) / 2 - 0.02; solid.rod(P.wood, [x, y0, at], [x, y0 + 0.07, at], r, 26).rod(P.wood, [x, y1 - 0.07, at], [x, y1, at], r, 26).rod(P.dark, [x, y1 - 0.005, at], [x, y1 + 0.006, at], 0.09, 12); for (let n = 0; n < Math.floor((h - 0.16) / 0.075); n++) ring(solid, n % 5 ? P.rubber : P.black, [x, y0 + 0.115 + n * 0.075, at], [0, 1, 0], r * 0.84 - (n % 2) * 0.015, 0.04, 26); fine.bolts(P.zinc, [x - r * 0.5, y1, at], [x + r * 0.5, y1, at], 2, [0, 1, 0], 0.04); }
    return done();
  }
  if (name === 'site-snowcat') { // The station's tracked carrier; `site-snowcab` is its cabin.
    from(); const t = w * 0.29;
    for (const a of [-1, 1]) { const cx = a * (w / 2 - t / 2), r = 0.43; solid.box(P.rubber, [t, r * 2, l - r * 2], [cx, r, 0]); for (const c of [-1, 1]) solid.rod(P.rubber, [cx - t / 2, r, c * (l / 2 - r)], [cx + t / 2, r, c * (l / 2 - r)], r, 20); for (let n = 0; n < 17; n++) { const at = -l / 2 + r + (n * (l - r * 2)) / 16; fine.box(P.zinc, [t, 0.04, 0.05], [cx, r * 2 + 0.015, at]); } for (let n = 0; n < 5; n++) solid.rod(P.dark, [cx + a * (t / 2 - 0.02), 0.36, -l * 0.33 + n * l * 0.165], [cx + a * (t / 2 + 0.03), 0.36, -l * 0.33 + n * l * 0.165], 0.27, 16).rod(P.orange, [cx + a * (t / 2 + 0.02), 0.36, -l * 0.33 + n * l * 0.165], [cx + a * (t / 2 + 0.05), 0.36, -l * 0.33 + n * l * 0.165], 0.12, 12); }
    solid.box(P.dark, [w - t * 2, 0.6, l - 0.3], [0, 0.65, 0]).box(P.red.under(1), [w, 0.1, l - 0.25], [0, 0.98, 0]).box(P.red.under(1), [w * 0.8, h - 1.02, l * 0.4], [0, (h + 1.02) / 2 - 0.02, l * 0.25]).box(P.zinc.under(1), [w - 0.04, 0.04, l * 0.45], [0, h - 0.03, -l * 0.24]).box(P.dark, [w - 0.2, h - 1.1, l * 0.43], [0, (h + 1) / 2, -l * 0.24]); sign(kit, flat, 'louvre', [0, h * 0.8, l * 0.45 + 0.012], [0, 0, 1], w * 0.6, 0.32);
    for (const a of [-1, 1]) { fine.box(stage.bulbs, [0.2, 0.13, 0.02], [a * w * 0.33, h * 0.8, l * 0.45 + 0.012]).box(P.zinc, [0.24, 0.17, 0.02], [a * w * 0.33, h * 0.8, l * 0.45 + 0.004]); sign(kit, flat, 'nine', [a * (w * 0.4 + 0.012), h * 0.8, l * 0.25], [a, 0, 0], 0.36); }
    stain(kit, 1, x, z1 + 0.6, 2.6, 2.6);
    return done();
  }
  if (name === 'site-snowcab') {
    from(); solid.box(P.red.under(1), [w, 0.1, l], [0, h - 0.05, 0]).box(P.red, [w * 0.94, h * 0.38, l * 0.96], [0, h * 0.19, 0]).box(P.glass, [w * 0.9, h * 0.56, l * 0.92], [0, h * 0.62, 0]);
    for (const a of [-1, 1]) for (const c of [-1, 0, 1]) solid.box(P.red, [0.08, h, 0.09], [a * (w * 0.47 - 0.03), h / 2, c * (l * 0.48 - 0.03)]); fine.box(P.dark, [w * 0.7, 0.13, 0.12], [0, h + 0.03, l / 2 - 0.1]); for (const a of [-0.6, -0.2, 0.2, 0.6]) fine.box(stage.bulbs, [0.2, 0.1, 0.02], [a, h + 0.03, l / 2 - 0.035]); fine.rod(P.orange.under(3), [0, h, 0], [0, h + 0.14, 0], 0.07, 12); solid.put(kit.snow, snowCap(w - 0.1, l - 0.35, 3, 0.05), new Matrix4().makeTranslation(0, h + 0.01, -0.12));
    return done();
  }
  if (name === 'site-wellhead') { from(); const c: V3[] = [[-w / 2 + 0.06, 0, -l / 2 + 0.06], [w / 2 - 0.06, 0, -l / 2 + 0.06], [w / 2 - 0.06, 0, l / 2 - 0.06], [-w / 2 + 0.06, 0, l / 2 - 0.06]]; c.forEach((p, n) => { solid.box(P.yellow, [0.12, h, 0.12], [p[0], h / 2, p[2]]); const q = c[(n + 1) % 4]!; for (const k of [0.32, 0.66, 0.97]) solid.beam(P.yellow, [p[0], h * k, p[2]], [q[0], h * k, q[2]], 0.07); }); for (const [at, out] of [[[0, h * 0.5, -l / 2], [0, 0, -1]], [[0, h * 0.5, l / 2], [0, 0, 1]]] as [V3, V3][]) { fine.box(P.white, [0.8, 0.52, 0.012], at); sign(kit, flat, 'keepout', [at[0], at[1], at[2] + out[2] * 0.012], out, 0.5); } return done(); }
  return name === 'site-leg';
}
