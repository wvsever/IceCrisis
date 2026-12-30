import { CatmullRomCurve3, CylinderGeometry, Matrix4, SphereGeometry, TorusGeometry, TubeGeometry, Vector3 } from 'three';
import type { Box, V3 } from '../sim/solid';
import type { PropName } from './assets';
import { cap, drift, icicles, prints, stain } from './station-snow';
import { bulkhead, chain, emergency, hangingLamp, shovel, tie, wrench } from './station-gear';
import { grating, gratingMaterial } from './station-grating';
import { dusted, PAINT, sign, type Kit, type Tone } from './station-steel';
import { flood } from './station-tower';

const P = PAINT, S = P.steel.under(1);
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
  const W = P.yellow.under(1), mesh = gratingMaterial(stage.noise, 0.5, [x0, x1]), tread = stage.photo('tread', { size: 1.1, paint: 0.7, tint: 0x4a5257, rough: 1.05, extra: dusted(0.12) }), vents = stage.game.level.vents.filter((v) => v.off === 'valve-gantry');
  for (let n = 0; n < bays; n++) {
    const z = z0 + n * step;
    // Panels of grating in frames of angle iron; solid plates at the ladder's end and around the valve.
    for (const [k, x] of [x0, mid].entries()) {
      const a = x + 0.012, b = x + (x1 - x0) / 2 - 0.012, c = z + 0.012, d = z + step - 0.012;
      if (n === bays - 1 || n === 4 && k === 1) solid.block(tread, [a, top - 0.04, c], [b, top, d]);
      else { grating(kit, mesh, a + 0.03, b - 0.03, c + 0.03, d - 0.03, top - 0.004); for (const e of [c, d - 0.035]) solid.block(P.steel, [a, top - 0.05, e], [b, top, e + 0.035]); for (const e of [a, b - 0.035]) solid.block(P.steel, [e, top - 0.05, c], [e + 0.035, top, d]); }
    }
    fine.bolts(P.zinc, [x0 + 0.25, top - 0.004, z + 0.1], [x1 - 0.25, top - 0.004, z + 0.1], 6, [0, 1, 0], 0.022);
  }
  // Heat comes up from closed pans under the steam grates.
  for (const v of vents) solid.block(P.black, [x0 + 0.08, top - 0.09, v.at[2] - 0.62], [x1 - 0.08, top - 0.012, v.at[2] + 0.62]);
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
  // What frost and people have added: caps on the flanges, icicles, ties, chains with hooks, lamps on their cables, plates on the rail.
  for (const [x, o] of [[x0, -1], [x1, 1]] as const) {
    for (let n = 0; n < 7; n++) if (n % 3 !== 1) cap(kit, fine, 0.1, 2.6 + (n % 2) * 0.8, [x - o * 0.05, top - 0.395, z0 + 2.4 + n * 3.6], n * 3 + x, { lip: 0.1, thick: 0.03, ice: 0 });
    icicles(kit, fine, [x - o * 0.06, top - 0.42, z0 + 0.4], [x - o * 0.06, top - 0.42, z1 - 0.4], 0.17, 0.6, x);
    for (let n = 0; n < 6; n++) { const z = z0 + 3.2 + n * 4.1; fine.box(P.white, [0.012, 0.21, 0.64], [x + o * 0.0, top + 0.64, z]); sign(kit, flat, n % 2 ? 'load' : 'slip', [x + o * 0.008, top + 0.64, z], [o, 0, 0], 0.6); sign(kit, flat, n % 2 ? 'load' : 'slip', [x - o * 0.008, top + 0.64, z], [-o, 0, 0], 0.6); for (const k of [-0.27, 0.27]) tie(fine, [x, top + 0.68, z + k], 'z', 0.03, n + k); }
    // A cable tied to the middle rail, and rime along it.
    for (let n = 0; n < 15; n++) { const z = z0 + 0.3 + n * 1.7; fine.cable(P.rubber, [x - o * 0.035, top + 0.7, z], [x - o * 0.035, top + 0.7, z + 1.7], 0.014, 0.05); tie(fine, [x - o * 0.02, top + 0.69, z], 'z', 0.036, n + x); }
  }
  for (let n = 0; n < bays; n++) { const z = z0 + (n + 0.5) * step; for (const [x, y, r] of [[18.2, 6.72, 0.075], [17.9, 6.74, 0.055]] as const) { fine.rod(P.zinc, [x, y, z - 0.02], [x, y, z + 0.02], r + 0.012, 12); icicles(kit, fine, [x, y - r, z - 1], [x, y - r, z + 1], 0.22, 0.34, n + x); } tie(fine, [14.06, 6.71, z], 'z', 0.075, n); icicles(kit, fine, [13.8, 6.63, z - 1], [13.8, 6.63, z + 1], 0.3, 0.26, n * 2); }
  for (const [x, z, l] of [[14.2, 50.2, 1.15], [17.2, 55.4, 0.9], [14.9, 66.6, 1.3]] as const) { chain(solid, P.zinc.worn(0.4), [x, top - 0.36, z], [x, top - 0.36 - l, z], 0.06); solid.box(P.yellow, [0.13, 0.17, 0.09], [x, top - 0.4 - l, z]).rod(P.steel, [x, top - 0.48 - l, z], [x, top - 0.6 - l, z], 0.02, 8); solid.put(P.steel, new TorusGeometry(0.06, 0.018, 7, 16, 4.6), new Matrix4().makeRotationZ(2.6).setPosition(x, top - 0.65 - l, z)); }
  emergency(kit, fine, [x0 - 0.02, top - 0.22, 50.6], [-1, 0, 0]); emergency(kit, fine, [x0 - 0.02, top - 0.22, 67], [-1, 0, 0]);
  for (const z of [52.4, 60.2, 68]) hangingLamp(kit, [16.9, top - 0.4, z], 0.55, z === 60.2 ? 3 : 0);
  wrench(fine, [14.1, top + 0.002, 70.2], 0.7); wrench(fine, [14.35, top + 0.002, 70.6], 2.1, 0.32); solid.box(P.red, [0.16, 0.2, 0.42], [x1 - 0.14, top + 0.12, 68.2]).box(P.red.worn(0.4), [0.17, 0.03, 0.43], [x1 - 0.14, top + 0.235, 68.2]); fine.rod(P.zinc, [x1 - 0.14, top + 0.29, 68.05], [x1 - 0.14, top + 0.29, 68.35], 0.012, 6);
}
/** One leg of the gantry: an H column in its box, with a foot plate. */
export function column(kit: Kit, b: Box) {
  const { solid, fine, flat } = kit, x = (b.min[0] + b.max[0]) / 2, z = (b.min[2] + b.max[2]) / 2, [, y0] = b.min, [, y1] = b.max;
  for (const k of [-1, 1]) solid.box(S, [0.6, y1 - y0, 0.05], [x, (y0 + y1) / 2, z + k * 0.275]); solid.box(P.steel, [0.2, y1 - y0, 0.5], [x, (y0 + y1) / 2, z]);
  for (let y = y0 + 1; y < y1; y += 1.3) solid.box(P.steel, [0.56, 0.02, 0.5], [x, y, z]);
  solid.box(S, [0.88, 0.05, 0.88], [x, y0 + 0.025, z]); for (const a of [-1, 1]) for (const c of [-1, 1]) fine.rod(P.zinc, [x + a * 0.37, y0 + 0.04, z + c * 0.37], [x + a * 0.37, y0 + 0.1, z + c * 0.37], 0.03, 6);
  for (const k of [-1, 1]) sign(kit, flat, 'hazard', [x, y0 + 0.75, z + k * 0.303], [0, 0, k], 0.6, 0.3); stain(kit, 3, x, z, 2, 2); drift(kit, x - 0.44, x + 0.44, z - 0.44, z + 0.44, y0, 0.3);
  for (const [k, y] of [[-1, 3.1], [1, 4.4]] as const) fine.box(P.zinc, [0.03, 0.03, 0.62], [x + k * 0.31, y0 + y, z]).rod(P.rubber, [x + k * 0.33, y0, z + 0.1], [x + k * 0.33, y1, z + 0.1], 0.018, 6).rod(P.rubber, [x + k * 0.33, y0, z + 0.05], [x + k * 0.33, y1, z + 0.05], 0.013, 6);
}

/** Everything along the crater walls, the tower's ropes, and what lies flat on the snow. */
export function site(kit: Kit) {
  const { stage, solid, fine, hung } = kit, props = kit.props, prop = (name: PropName, at: V3, turn = 0, scale = 1) => stage.putProp(props, name, at, turn, scale);
  // Ropes that hold the tower against the wind, and the power line.
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) { const to: V3 = [x * 22.5, 13.4, 59 + z * 20.5]; hung.hang(P.zinc.under(1), [x * 1.35, 21.6, 59 + z * 1.35], to, 0.024, 0.55, 5).hang(P.zinc.under(1), [x * 2, 14.2, 59 + z * 2], [to[0], 11, to[2] - z * 1.5], 0.02, 0.4, 5); fine.box(P.rust, [0.3, 0.32, 0.32], to).box(P.rust, [0.3, 0.28, 0.28], [to[0], 11, to[2] - z * 1.5]); }
  // Light masts at the walls.
  for (const [x, z] of [[-21.75, 43.6], [21.75, 57], [-21.75, 64.6], [21.75, 75]] as const) {
    const o = -Math.sign(x); solid.rod(P.zinc.under(1), [x, 2, z], [x, 11.6, z], 0.085, 10, 0.055).box(S, [0.42, 0.05, 0.42], [x, 2.03, z]).beam(P.zinc, [x, 11.3, z - 0.95], [x, 11.3, z + 0.95], 0.07).beam(P.zinc, [x, 9, z], [x - o * 0.9, 9.4, z], 0.05); fine.box(P.green, [0.16, 0.42, 0.3], [x + o * 0.14, 3.5, z]);
    for (const k of [-0.72, -0.24, 0.24, 0.72]) flood(kit, [x + o * 0.12, 11.55, z + k], [o, -0.55, k * 0.4], 0.38);
    hung.hang(P.rubber.under(1), [x, 11.1, z], [-o * 2.2, 12.6, 59 + Math.sign(z - 59) * 2], 0.024, 1.6).hang(P.black, [x, 10.9, z], [-o * 2.2, 12.3, 59 + Math.sign(z - 59) * 2], 0.013, 2.1, 5); drift(kit, x - 0.21, x + 0.21, z - 0.21, z + 0.21, 2, 0.32); solid.box(P.dark, [0.3, 0.12, 0.3], [x, 2.1, z]); bulkhead(kit, fine, [x + o * 0.23, 4.3, z], [o, 0, 0], 0); for (let y = 4.4; y < 11; y += 0.9) tie(fine, [x, y, z], 'y', 0.09, y); fine.rod(P.rubber, [x + o * 0.095, 3.7, z], [x + o * 0.07, 11.2, z], 0.013, 6); icicles(kit, fine, [x, 11.25, z - 0.9], [x, 11.25, z + 0.9], 0.13, 0.4, z);
  }
  // West wall: a line of boilers' supplies; east wall: spares under the gantry. All within a metre of the ice.
  const drums = (x: number, z: number, count: number, turn: number) => { for (let n = 0; n < count; n++) { const o = -Math.sign(x); prop(n % 4 === 3 ? 'barrel-plastic' : 'barrel-steel', [x + (n % 2) * o * 0.12, 2.12, z + n * 0.62], turn + n * 1.7, 1); } pallet(kit, [Math.sign(x) * 21.6, 2, z + (count - 1) * 0.31], count * 0.62 + 0.3); };
  drums(-21.55, 49.4, 4, 0.3); drums(21.5, 44.4, 5, 1); drums(21.5, 69.6, 3, 2);
  for (const [x, z, t] of [[-21.55, 45.3, 0.05], [21.5, 38.8, 1.5], [21.5, 72.3, 0.1]] as const) { pallet(kit, [x, 2, z], 1.3); prop('crate-wood', [x, 2.13, z], t); prop('crate-wood', [x + 0.03, 2.58, z + 0.05], t + 0.12); if (z < 60) prop('crate-metal', [x, 3.03, z], Math.PI / 2, 0.62); }
  cylinders(kit, -21.6, 39.9, 5); cylinders(kit, 21.6, 61.2, 6);
  for (const [name, x, z] of [['utility-b', -21.6, 60.6], ['utility-a', -21.6, 61.6], ['utility-b', 21.55, 53.4], ['utility-a', 21.6, 79.9]] as const) { prop(name, [x, 2, z], x < 0 ? Math.PI / 2 : -Math.PI / 2, 1.25); drift(kit, x - 0.3, x + 0.3, z - 0.5, z + 0.5, 2, 0.34); }
  prop('rack', [-21.55, 2, 63], Math.PI / 2); prop('jerrycan', [-21.35, 1.67, 48.1], 0.4); prop('jerrycan', [21.6, 1.67, 50.1], 2); prop('propane', [21.45, 2, 41.5], 1, 1.4); for (const [x, z] of [[-21.5, 59.8], [21.5, 52.5]] as const) prop('extinguisher', [x, 2.75, z], x < 0 ? Math.PI / 2 : -Math.PI / 2);
  // Trays and pipes on anchors in the ice, round the whole crater.
  for (const x of [-22, 22]) {
    const o = -Math.sign(x); solid.pipe(P.jacket, [[x, 4.15, 38], [x, 4.15, 81.3], [x + o * 10, 4.15 + 2.6, 81.9]], 0.11).pipe(P.zinc, [[x, 4.55, 37.4], [x, 4.55, 81]], 0.05); for (let n = 0; n < 4; n++) solid.cable(P.rubber.under(1), [x + o * 0.05, 4.8, 37.5 + n * 11], [x + o * 0.05, 4.8, 48.5 + n * 11], 0.03, 0.22).cable(P.black, [x + o * 0.02, 4.8, 37.5 + n * 11], [x + o * 0.02, 4.8, 48.5 + n * 11], 0.022, 0.4);
    for (let z = 38.5; z < 81; z += 3.4) { solid.beam(S, [x - o * 0.6, 4, z], [x + o * 0.22, 4, z], 0.07); fine.beam(S, [x - o * 0.6, 3.5, z], [x + o * 0.12, 3.98, z], 0.05).box(S, [0.05, 1.5, 0.08], [x - o * 0.05, 4.4, z]); }
  }
  cable(kit, [[-21.6, 61], [-19.5, 59.6], [-16.4, 58.2], [-14, 61.3], [-9.6, 61.2], [-5, 59.4], [-3.6, 58.6]]); cable(kit, [[-21.6, 60.8], [-18, 57.2], [-14.2, 53], [-8, 56.6], [-3.6, 57.4]]); cable(kit, [[21.5, 53.3], [18.6, 52.2], [12, 55.5], [7, 54.2], [3.6, 57.2]]); cable(kit, [[21.5, 53.6], [17, 56.4], [11, 57.8], [6, 57], [3.6, 58.2]]);
  // Trampled, oily and wet snow.
  stain(kit, 0, 0, 59, 12.5, 12.5, 0.4); stain(kit, 0, 0, 54, 9, 5, 0.1); stain(kit, 0, 4, 63, 6, 5, 0.6); stain(kit, 1, -2.6, 53.8, 4, 2.4, 0.5); stain(kit, 1, 4.6, 56.5, 3, 5, 0.1); stain(kit, 1, -5, 60, 3, 5, 0.3); stain(kit, 1, 16, 60, 5, 9, 0.1); stain(kit, 0, 16, 53, 6, 4, 0.2); stain(kit, 0, 16, 65, 5, 4, 1.2); stain(kit, 1, -20.6, 50, 2.6, 6); stain(kit, 1, 20.5, 45, 2.6, 7); stain(kit, 3, -11.7, 53, 3, 3); stain(kit, 3, 13, 40.4, 6, 2); stain(kit, 1, -9.3, 57, 2.4, 6, 0.2); stain(kit, 1, 20.6, 70, 2.4, 4);
  // The snow vehicle's turns, the paths between the places of work, and single walks away from them.
  prints(kit, 2, [[-17.6, 42.6], [-14.6, 43.4], [-8.4, 43.2], [-3.6, 46.2], [-4.6, 50.6], [-7.4, 54], [-8.6, 59], [-7.2, 63.6], [-3, 65.2]]);
  prints(kit, 2, [[-2.2, 36.6], [-0.4, 41], [3.4, 45.2], [7.4, 48.6], [8.1, 54], [10.4, 59], [10.6, 67], [6.6, 72]]);
  prints(kit, 2, [[-17.4, 41.2], [-13.4, 38.9], [-6, 38.4], [0.4, 39.8], [5.4, 44.2]]);
  prints(kit, 5, [[-18.4, 57.6], [-15.4, 60.4], [-9.4, 61.4], [-5.2, 60.4]]); prints(kit, 5, [[-18.2, 58.4], [-17.2, 62.2], [-17.2, 65]]); prints(kit, 5, [[-2.8, 49.6], [-4.4, 53.4], [-4.6, 58], [-4.9, 62.8], [-1.6, 63.9], [2.8, 63.7]]); prints(kit, 5, [[4.4, 60], [6.6, 57.6], [8.6, 56.6]]); prints(kit, 5, [[2.4, 49.4], [0, 49.7], [-2.8, 49.6]]);
  prints(kit, 4, [[-17.8, 44.2], [-13.2, 50.4], [-9.4, 52.6], [-5, 52]]); prints(kit, 4, [[8.2, 53.8], [5.6, 50.4], [3, 49.6]]); prints(kit, 4, [[1.2, 37], [1.8, 43], [0.6, 48.8]]); prints(kit, 4, [[-18.4, 58.8], [-18.7, 69]]); prints(kit, 4, [[8.6, 58], [12.6, 59.2], [15.8, 58.6], [19.6, 55]]); prints(kit, 4, [[2.6, 72.4], [-9.6, 72.6], [-17.8, 71.4]]); prints(kit, 4, [[-1.6, 79.4], [-6.4, 79.2]], 5);
  stain(kit, 0, -0.4, 49.6, 3.4, 2.2, 0.2); stain(kit, 1, 8, 53.4, 2.2, 3, 0.2); stain(kit, 1, 16, 47.4, 3, 2, 0.4);
  // What lies about.
  wrench(fine, [-16.9, 2.03, 65.2], 0.5); wrench(fine, [-16.75, 2.03, 64.9], 1.9, 0.3); wrench(fine, [1.3, 5.03, 79], 1.2); shovel(solid, [-13.52, 2, 58.6], [-13.04, 3.46, 58.5]); shovel(solid, [8.92, 2, 64.4], [8.63, 3.5, 64.3]);
  for (const z of [37.2, 79]) stage.lamp([z > 50 ? 7 : 2, z > 50 ? 7 : 5, z], 0xffd2a0, 3);
}
function pallet(kit: Kit, at: V3, long: number) { const { solid } = kit; for (let n = -2; n <= 2; n++) solid.box(P.wood, [0.17, 0.022, long], [at[0] + n * 0.2, at[1] + 0.12, at[2]]); for (const k of [-1, 0, 1]) solid.box(P.wood, [0.95, 0.09, 0.1], [at[0], at[1] + 0.06, at[2] + k * (long / 2 - 0.08)]); drift(kit, at[0] - 0.48, at[0] + 0.48, at[2] - long / 2, at[2] + long / 2, at[1], 0.3); }
/** Gas bottles in a rack against the wall. */
function cylinders(kit: Kit, x: number, z: number, count: number) {
  const { solid, fine } = kit, long = count * 0.29, o = -Math.sign(x);
  for (let n = 0; n < count; n++) { const at = z + (n - (count - 1) / 2) * 0.29, tone = [P.blue, P.white, P.rust][n % 3]!; solid.rod(tone, [x, 2.08, at], [x, 3.45, at], 0.12, 12).put(tone, new SphereGeometry(0.12, 12, 6, 0, 7, 0, 1.6), new Matrix4().makeTranslation(x, 3.45, at)); fine.rod(P.brass, [x, 3.55, at], [x, 3.72, at], 0.03, 6); }
  for (const y of [2.5, 3.2]) solid.box(P.yellow, [0.03, 0.05, long + 0.1], [x + o * 0.14, y, z]); for (const k of [-1, 1]) solid.box(P.yellow, [0.36, 1.5, 0.04], [x, 2.75, z + k * (long / 2 + 0.05)]); solid.box(S, [0.4, 0.06, long + 0.14], [x, 2.05, z]); drift(kit, x - 0.2, x + 0.2, z - long / 2, z + long / 2, 2, 0.36); cap(kit, fine, 0.3, long, [x, 3.6, z], z, { lip: 0.06, thick: 0.03, ice: 0 });
}
/** Power cables that lie on the snow the way they were thrown down: never straight, half sunk, here and there under it. */
function cable(kit: Kit, points: [number, number][]) {
  const path = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal'), long = path.getLength(), n = Math.round(long / 0.35), seed = points[0]![1] * 3.1 + points[1]![0];
  for (const [k, r] of [[0, 0.032], [1, 0.02]] as const) {
    const lie = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, p = path.getPointAt(t), d = path.getTangentAt(t), v = t * long, loose = Math.min(1, v, long - v), side = (Math.sin(v * 0.9 + seed) * 0.16 + Math.sin(v * 2.3 + seed * 2 + k * 2) * 0.06 + (k - 0.5) * 0.13) * loose; return new Vector3(p.x + d.z * side, 2.006 + 0.03 * Math.sin(v * 0.83 + seed * 1.3 + k) * loose, p.z - d.x * side); });
    kit.solid.put(k ? P.orange.worn(0) : P.rubber, new TubeGeometry(new CatmullRomCurve3(lie), n * 2, r, 7));
  }
}
