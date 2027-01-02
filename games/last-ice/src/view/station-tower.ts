import { AdditiveBlending, BoxGeometry, CylinderGeometry, Matrix4, Sprite, SpriteMaterial, TorusGeometry, Vector3, type Material } from 'three';
import type { V3 } from '../sim/solid';
import { glowTexture } from './effects';
import { sheet } from './station-container';
import { chain, emergency, fan, flange, gauge, louvre, tag, tie, turned } from './station-gear';
import { drift, icicles, stain } from './station-snow';
import { dusted, PAINT, sign, thing, type Kit, type Parts, type Tone } from './station-steel';

const Z = 59, FOOT = 3.2, HIGH = 22, BAYS = 7, BAY = HIGH / BAYS, LEAN = 0.095;
/** Half the tower's width at a height over the drill floor. */
const half = (h: number) => 3.1 - h * LEAN;
const P = PAINT, STEEL = P.steel.under(2), ZINC = P.zinc.under(2);

/** A round thing between two points, cut like a wheel: hand wheels, reels, sheaves. */
export function ring(p: Parts, tone: Material, at: V3, axis: V3, radius: number, thick: number, sides = 20) {
  p.put(tone, new TorusGeometry(radius, thick, 6, sides), new Matrix4().lookAt(new Vector3(...axis), new Vector3(), Math.abs(axis[1]) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).setPosition(...at));
}
export function handwheel(p: Parts, at: V3, axis: V3, radius: number, tone: Tone = P.red) {
  ring(p, tone, at, axis, radius, radius * 0.09); const a = new Vector3(...axis).normalize(), s = Math.abs(a.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0), t = a.clone().cross(s);
  for (let n = 0; n < 3; n++) { const d = s.clone().multiplyScalar(Math.cos(n * 2.094)).addScaledVector(t, Math.sin(n * 2.094)).multiplyScalar(radius); p.rod(tone, at, [at[0] + d.x, at[1] + d.y, at[2] + d.z], radius * 0.055, 5); }
  p.rod(P.zinc, [at[0] - a.x * 0.14, at[1] - a.y * 0.14, at[2] - a.z * 0.14], [at[0] + a.x * 0.03, at[1] + a.y * 0.03, at[2] + a.z * 0.03], radius * 0.1, 6);
}
/** A floodlight that looks along `out`. */
export function flood(kit: Kit, at: V3, out: V3, size = 0.42) {
  const m = new Matrix4().lookAt(new Vector3(...out), new Vector3(), new Vector3(0, 1, 0)).setPosition(...at), was = kit.solid.frame.clone();
  kit.solid.frame.multiply(m); kit.fine.frame.multiply(m);
  kit.solid.box(P.dark.under(1), [size, size * 0.72, 0.13], [0, 0, 0]); for (let n = -2; n <= 2; n++) kit.fine.box(P.dark, [0.02, size * 0.6, 0.07], [n * size * 0.17, 0, -0.09]);
  kit.fine.box(kit.stage.bulbs, [size * 0.84, size * 0.56, 0.012], [0, 0, 0.068]).box(P.zinc, [size + 0.03, 0.03, 0.05], [0, size * 0.37, 0.05]).box(P.zinc, [size + 0.03, 0.03, 0.05], [0, -size * 0.37, 0.05]);
  kit.solid.frame.copy(was); kit.fine.frame.copy(was);
}

/** The steel base under the tower: beams with ribs, plates, valves and gauges. Fills x +-3.5, z 55.5 to 62.5, y 2 to 3.2. */
export function base(kit: Kit) {
  const { solid, fine, flat } = kit, tread = kit.stage.photo('tread', { size: 1.3, paint: 0.75, tint: 0x3d4347, rough: 1.1, extra: dusted(0.04) });
  solid.at(0, 0, Z); fine.at(0, 0, Z); flat.at(0, 0, Z);
  // Deck with a square opening over the borehole, closed by bars.
  for (const [x0, x1, z0, z1] of [[-3.5, 3.5, -3.5, -1], [-3.5, 3.5, 1, 3.5], [-3.5, -1, -1, 1], [1, 3.5, -1, 1]] as const) solid.block(tread, [x0, 3.12, z0], [x1, 3.2, z1]);
  for (let n = 0; n <= 28; n++) solid.box(P.dark, [0.018, 0.07, 2], [-1 + n / 14, 3.163, 0]); for (let n = 0; n <= 8; n++) fine.box(P.dark, [2, 0.03, 0.02], [0, 3.17, -1 + n / 4]);
  for (const [x, z, w, l] of [[0, -1.06, 2.24, 0.12], [0, 1.06, 2.24, 0.12], [-1.06, 0, 0.12, 2], [1.06, 0, 0.12, 2]] as const) fine.box(P.yellow, [w, 0.012, l], [x, 3.203, z]);
  solid.box(P.black, [2.1, 0.02, 2.1], [0, 2.55, 0]); fine.rod(kit.heat, [0, 2.56, 0], [0, 2.6, 0], 0.92, 28); fine.rod(P.rust, [0, 2.4, 0], [0, 3.1, 0], 0.34, 20);
  // Four sides: a heavy beam with ribs, and small things in the bays.
  for (let s = 0; s < 4; s++) {
    for (const p of [solid, fine, flat]) p.at(0, 0, Z, s * Math.PI / 2);
    solid.block(P.yellow.under(1), [-3.5, 3.02, 3.3], [3.5, 3.12, 3.5]).block(P.steel, [-3.5, 2.06, 3.32], [3.5, 3.02, 3.4]).block(P.steel.under(1), [-3.5, 1.94, 3.28], [3.5, 2.07, 3.5]);
    for (let n = 0; n <= 10; n++) { const x = -3.47 + n * 0.694; solid.block(P.steel, [x - 0.013, 2.07, 3.4], [x + 0.013, 3.02, 3.49]); fine.bolts(P.zinc, [x - 0.12, 2.07, 3.45], [x + 0.12, 2.07, 3.45], 2, [0, 1, 0], 0.028); }
    fine.bolts(P.zinc, [-3.3, 3.07, 3.5], [3.3, 3.07, 3.5], 17, [0, 0, 1], 0.026);
    solid.pipe(P.dark, [[-3.3, 2.86, 3.45], [3.3, 2.86, 3.45]], 0.035); fine.cable(P.rubber, [-3.2, 2.75, 3.46], [1.1, 2.72, 3.46], 0.02, 0.22).cable(P.rubber, [0.2, 2.74, 3.47], [3.2, 2.76, 3.47], 0.016, 0.3);
    sign(kit, flat, 'hazard', [-2.1, 3.07, 3.503], [0, 0, 1], 2.3, 0.095); sign(kit, flat, 'hazard', [2.1, 3.07, 3.503], [0, 0, 1], 2.3, 0.095);
    // Gauge board, hand wheels, a cabinet.
    const g = s % 2 ? 1.74 : -1.74;
    solid.box(P.dark, [0.6, 0.42, 0.06], [g, 2.6, 3.46]); for (const k of [-0.15, 0.15]) { gauge(kit, fine, flat, [g + k, 2.64, 3.53], [0, 0, 1], 0.125, 0.5 + 0.2 * Math.sin(s * 3 + k * 9)); fine.pipe(P.brass, [[g + k, 2.54, 3.5], [g + k, 2.3, 3.5], [g + k * 2.2, 2.3, 3.5], [g + k * 2.2, 2.08, 3.48]], 0.012, 0.04, 8); }
    for (const x of [-0.35 - g * 0.35, 0.2 - g * 0.45]) { handwheel(fine, [x, 2.5, 3.6], [0, 0, 1], 0.13); fine.rod(P.brass, [x, 2.5, 3.4], [x, 2.5, 3.5], 0.05, 8); }
    // Cabinet with a door, a latch and lights; flanged pipes, a cooling fan, hoses in clips and what the cold has made of all this.
    const q = -g * 1.42; solid.box(P.green, [0.62, 0.66, 0.13], [q, 2.52, 3.45]); fine.box(P.green, [0.54, 0.58, 0.02], [q, 2.52, 3.525]).box(P.zinc, [0.025, 0.11, 0.025], [q + 0.22, 2.52, 3.545]).bolts(P.zinc, [q - 0.24, 2.78, 3.53], [q + 0.24, 2.78, 3.53], 2, [0, 0, 1], 0.01); for (const y of [2.34, 2.7]) fine.rod(P.zinc, [q - 0.28, y - 0.04, 3.53], [q - 0.28, y + 0.04, 3.53], 0.012, 7); fine.box(P.white, [0.21, 0.26, 0.004], [q - 0.05, 2.5, 3.537]); sign(kit, flat, 'volts', [q - 0.05, 2.5, 3.541], [0, 0, 1], 0.19);
    for (const [n, t] of [P.green.light(), P.orange.light(0.2 + s * 0.2), P.red.emergency()].entries()) fine.rod(t, [q - 0.12 + n * 0.09, 2.72, 3.53], [q - 0.12 + n * 0.09, 2.72, 3.549], 0.013, 10);
    solid.pipe(P.jacket, [[-0.55, 2.02, 3.44], [-0.55, 2.24, 3.44], [0.62, 2.24, 3.44], [0.62, 2.02, 3.44]], 0.055, 0.12, 14); flange(fine, [0.05, 2.24, 3.44], [1, 0, 0], 0.095, P.red, 6, 0.022);
    if (s === 1 || s === 3) fan(kit, fine, [0.05, 2.62, 3.47], [0, 0, 1], 0.21, s === 1 ? 11 : -9); if (s === 2) louvre(fine, P.steel, [1.35, 2.62, 3.43], [0, 0, 1], 0.6, 0.42);
    for (let n = 0; n < 9; n++) tie(fine, [-3 + n * 0.72, 2.86, 3.45], 'x', 0.042, n + s); icicles(kit, fine, [-3.4, 3.02, 3.46], [3.4, 3.02, 3.46], 0.09, 0.26, s * 5 + 1); icicles(kit, fine, [-0.5, 2.19, 3.45], [0.6, 2.19, 3.45], 0.05, 0.12, s * 3);
    chain(fine, P.zinc, [-g * 0.55 - 0.5, 3.0, 3.5], [-g * 0.55 + 0.5, 3.0, 3.5], 0.045, 0.22);
  }
  for (const p of [solid, fine, flat]) p.at();
  drift(kit, -3.5, 3.5, 55.5, 62.5, 2, 0.2); stain(kit, 1, 1.5, 57, 2.6, 2.2, 0.4, 3.215); tag(kit, fine, [-1.3, 2.36, 55.36], 0); tag(kit, fine, [1.9, 2.36, 55.36], 2);
  turned(fine, P.steel, [2.2, 3.2, 57], [0, 1, 0], [[0.11, 0], [0.13, 0.05], [0.12, 0.052], [0.1, 0.01], [0.001, 0.008]], 18);
  sign(kit, flat, 'keepout', [-0.35, 2.55, 55.592], [0, 0, -1], 0.62); sign(kit, flat, 'heart', [2.5, 2.3, 55.592], [0, 0, -1], 0.62); sign(kit, flat, 'hot', [3.41, 2.6, 58.2], [1, 0, 0], 0.32); sign(kit, flat, 'hot', [-3.41, 2.6, 59.6], [-1, 0, 0], 0.32);
}

/** The tower itself, and the drill in it. */
export function tower(kit: Kit) {
  const { stage, solid, fine, flat } = kit, y = (h: number) => FOOT + h;
  for (let s = 0; s < 4; s++) {
    // One face, looking along +Z before it is turned. Face 2 looks at the entrance.
    for (const p of [solid, fine, flat]) p.at(0, 0, Z, s * Math.PI / 2);
    for (let n = 0; n < BAYS; n++) {
      const a = n * BAY, b = a + BAY, w = half(a), v = half(b), thick = 0.27 - n * 0.018;
      solid.girder(STEEL, [w, y(a), w], [v, y(b), v], thick);
      solid.beam(STEEL, [-v, y(b), v], [v, y(b), v], 0.1, 0.16);
      const brace = (from: V3, to: V3) => solid.beam(STEEL, from, to, 0.05, 0.095);
      if (n === 0) for (const k of [-1, 1]) brace([k * half(BAY * 0.55), y(BAY * 0.55), half(BAY * 0.55)], [k * v * 0.35, y(b), v]);
      else { brace([-w, y(a), w], [v, y(b), v]); brace([w, y(a), w - 0.05], [-v, y(b), v - 0.05]); const c = half(a + BAY * w / (w + v)); fine.box(STEEL, [0.3, 0.3, 0.016], [0, y(a + BAY * w / (w + v)), c + 0.01]); }
      // Gusset plates with their bolts, and splices in the legs.
      for (const k of [-1, 1]) { const gx = k * (v - 0.2); fine.box(STEEL, [0.42, 0.46, 0.02], [gx, y(b), v + 0.06]); if (n < 4) for (const [i, j] of [[-0.14, -0.16], [0.14, -0.16], [-0.14, 0.16], [0.14, 0.16], [0, 0]] as const) fine.rod(P.zinc, [gx + i, y(b) + j, v + 0.07], [gx + i, y(b) + j, v + 0.092], 0.022, 6); }
    }
    solid.box(STEEL, [0.6, 0.05, 0.6], [3.1, FOOT + 0.025, 3.1]); fine.bolts(P.zinc, [2.88, FOOT + 0.05, 3.32], [3.32, FOOT + 0.05, 3.32], 3, [0, 1, 0], 0.035).bolts(P.zinc, [2.88, FOOT + 0.05, 2.88], [3.32, FOOT + 0.05, 2.88], 3, [0, 1, 0], 0.035);
    // Wind walls around the drill floor's roof keep the crew alive; the side to the entrance is open.
    if (s !== 2) for (let k = 0; k < (s === 1 ? 1 : 2); k++) { const a = (k + 1) * BAY, w = half(a + BAY) * 2 - 0.2, m = new Matrix4().makeRotationX(-Math.atan(LEAN)).multiply(new Matrix4().makeRotationY(-Math.PI / 2)).setPosition(0, y(a + BAY / 2), half(a + BAY / 2) + 0.09); solid.put(k ? P.green.under(2) : P.white.under(2), sheet(w, BAY - 0.24, s * 3 + k), m); solid.put(P.dark, new BoxGeometry(0.02, BAY - 0.24, w), new Matrix4().makeTranslation(-0.115, 0, 0).premultiply(m)); }
    // Floodlights on two levels.
    for (const [n, k] of [[2, -1], [5, 1]] as const) { const v = half(n * BAY); flood(kit, [k * (v - 0.35), y(n * BAY) + 0.32, v + 0.3], [k * 0.35, -0.75, 1], 0.46); fine.box(P.zinc, [0.05, 0.3, 0.3], [k * (v - 0.35), y(n * BAY) + 0.12, v + 0.15]); }
  }
  for (const p of [solid, fine, flat]) p.at();
  solid.box(P.blue.under(2), [2.5, 0.78, 0.05], [0, y(BAY) + 0.62, Z - half(BAY + 0.6) - 0.12]); sign(kit, flat, 'heart', [0, y(BAY) + 0.62, Z - half(BAY + 0.6) - 0.15], [0, 0, -1], 2.3);
  for (const x of [-1.6, 1.6]) emergency(kit, fine, [x, y(BAY) + 0.62, Z - half(BAY + 0.6) - 0.13], [0, 0, -1], 7);
  // Ladder with a safety cage up the east side, its lowest part pulled up, and platforms on the way.
  const lean = new Matrix4().makeRotationZ(Math.atan(LEAN));
  solid.frame.makeTranslation(half(3.4) + 0.07, FOOT + 3.4, Z + 1.25).multiply(lean); solid.ladder(P.yellow.under(1), [0, 0, 0], HIGH - 3.4, Math.PI / 2, true); solid.at();
  const grate = stage.photo('grate', { size: 1, paint: 0.8, tint: 0x4d5457, snow: 0.5 });
  for (const n of [3, 5]) {
    const v = half(n * BAY), h = y(n * BAY) + 0.1; solid.block(grate, [v + 0.05, h - 0.05, Z - v], [v + 1.15, h, Z + v]); for (const z of [-v, -v / 3, v / 3, v]) solid.beam(STEEL, [v, h - 0.1, Z + z], [v + 1.15, h - 0.1, Z + z], 0.07, 0.1).beam(STEEL, [v + 1.05, h - 0.12, Z + z], [v + 0.02, h - 1, Z + z], 0.05);
    solid.railing(P.yellow.under(1), [[v + 0.1, h, Z - v], [v + 1.12, h, Z - v], [v + 1.12, h, Z + v], [v + 0.1, h, Z + v]], 1.05, 1.1);
  }
  // Crown: platform, sheaves, hoist and instruments.
  const top = y(HIGH), v = half(HIGH);
  solid.block(grate, [-1.45, top + 0.08, Z - 1.45], [1.45, top + 0.14, Z + 1.45]); for (const k of [-1, 1]) solid.girder(STEEL, [-1.45, top - 0.04, Z + k * v], [1.45, top - 0.04, Z + k * v], 0.24).girder(STEEL, [k * v, top - 0.05, Z - 1.45], [k * v, top - 0.05, Z + 1.45], 0.22);
  solid.railing(P.yellow.under(1), [[-1.4, top + 0.14, Z - 1.4], [1.4, top + 0.14, Z - 1.4], [1.4, top + 0.14, Z + 1.4], [-1.4, top + 0.14, Z + 1.4], [-1.4, top + 0.14, Z - 1.4]], 1.05, 1.4);
  for (let n = -2; n <= 2; n++) { solid.rod(P.dark, [n * 0.17 - 0.05, top + 0.55, Z], [n * 0.17 + 0.05, top + 0.55, Z], 0.42, 20); ring(fine, P.zinc, [n * 0.17, top + 0.55, Z], [1, 0, 0], 0.42, 0.03); } solid.rod(P.zinc, [-0.6, top + 0.55, Z], [0.6, top + 0.55, Z], 0.07); for (const x of [-0.55, 0.55]) solid.beam(STEEL, [x, top + 0.1, Z - 0.5], [x, top + 0.7, Z], 0.1).beam(STEEL, [x, top + 0.1, Z + 0.5], [x, top + 0.7, Z], 0.1);
  for (const x of [-0.95, 0.95]) solid.beam(STEEL, [x, top + 0.14, Z + 0.9], [0, top + 2.1, Z + 0.3], 0.09); solid.beam(STEEL, [0, top + 2.1, Z + 0.35], [0, top + 2.1, Z - 0.8], 0.12);
  solid.rod(ZINC, [0, top + 2.1, Z], [0, top + 2.35, Z], 0.05).rod(P.dark, [0, top + 2.3, Z], [0, top + 2.38, Z], 0.12); fine.rod(ZINC, [-1.35, top, Z + 1.35], [-1.35, top + 3.4, Z + 1.35], 0.022, 6, 0.006).rod(ZINC, [1.35, top, Z + 1.35], [1.35, top + 2.2, Z + 1.35], 0.025, 6); for (let n = 0; n < 3; n++) { const a = n * 2.094; fine.rod(ZINC, [1.35, top + 2.2, Z + 1.35], [1.35 + Math.cos(a) * 0.2, top + 2.2, Z + 1.35 + Math.sin(a) * 0.2], 0.01, 4).rod(P.dark, [1.35 + Math.cos(a) * 0.2, top + 2.16, Z + 1.35 + Math.sin(a) * 0.2], [1.35 + Math.cos(a) * 0.2, top + 2.24, Z + 1.35 + Math.sin(a) * 0.2], 0.05, 6); }
  // Travelling block and top drive on two rails; hoses hang from the leg.
  const head = 13.6;
  for (const x of [-0.75, 0.75]) { solid.girder(P.dark, [x, 7, Z + 0.45], [x, 24.9, Z + 0.45], 0.13); for (let n = 2; n <= BAYS; n++) { const k = half(n * BAY); solid.beam(STEEL, [x, y(n * BAY), Z + 0.45], [x, y(n * BAY), Z + k], 0.07); } }
  for (let n = 0; n < 8; n++) fine.rod(P.zinc, [-0.36 + n * 0.103, head + 3.6, Z + (n % 2 ? 0.12 : -0.12)], [-0.36 + n * 0.103, top + 0.55, Z + (n % 2 ? 0.4 : -0.4)], 0.013, 4);
  solid.box(P.yellow, [0.95, 0.85, 0.42], [0, head + 3.2, Z]).box(P.dark, [0.3, 0.5, 0.3], [0, head + 2.6, Z]); for (let n = -1; n <= 1; n++) solid.rod(P.dark, [n * 0.24 - 0.06, head + 3.3, Z], [n * 0.24 + 0.06, head + 3.3, Z], 0.38, 18); sign(kit, flat, 'hazard', [0, head + 2.95, Z - 0.215], [0, 0, -1], 0.93, 0.2);
  ring(solid, P.dark, [0, head + 2.25, Z], [0, 0, 1], 0.17, 0.05); for (const x of [-0.3, 0.3]) solid.rod(P.zinc, [x * 0.4, head + 2.15, Z], [x, head + 1.4, Z], 0.045);
  solid.box(P.blue, [1.15, 0.75, 0.7], [0, head + 1.05, Z]).rod(P.dark, [-0.38, head + 1.35, Z - 0.1], [-0.38, head + 1.95, Z - 0.1], 0.2, 14).rod(P.dark, [0.38, head + 1.35, Z - 0.1], [0.38, head + 1.95, Z - 0.1], 0.2, 14).box(P.dark, [1.6, 0.14, 0.2], [0, head + 1.2, Z + 0.4]).rod(P.steel, [0, head + 0.35, Z], [0, head + 0.7, Z], 0.24, 16); sign(kit, flat, 'hazard', [0, head + 0.78, Z - 0.353], [0, 0, -1], 1.1, 0.12);
  const hose = (a: V3, b: V3, sag: number, r = 0.055) => solid.cable(P.rubber, a, b, r, sag, 8);
  hose([-2.05, 12.2, Z + 1.9], [-0.35, head + 0.6, Z + 0.25], 2.4, 0.07); hose([-2, 12.3, Z + 1.7], [-0.45, head + 1.1, Z + 0.3], 2.9, 0.035); hose([-2, 12.35, Z + 1.6], [-0.5, head + 1.2, Z + 0.3], 3.1, 0.03);
  // Hot water ring: the three mains meet here and go up to the head.
  const main = P.jacket, r = 0.12, e = 2.45, q = 6.6;
  solid.pipe(main, [[-e, q, Z - e], [e, q, Z - e], [e, q, Z + e], [-e, q, Z + e], [-e, q, Z - e]], r).pipe(main, [[-2.2, q, Z + e], [-2.2, 12.2, Z + 1.95]], 0.09);
  for (const [x, z, a] of [[-e, 1.6, 0], [e, 0, 0], [e - 0.5, e, 1], [-1, -e, 1], [1.4, -e, 1]] as const) for (const k of [-1, 1]) fine.rod(P.orange, a ? [x + k * 0.1, q, Z + z] : [x, q, Z + z + k * 0.1], a ? [x + k * 0.17, q, Z + z] : [x, q, Z + z + k * 0.17], r * 1.35, 12);
  // Cable tray down one leg.
  for (let n = 0; n < 5; n++) fine.rod(P.rubber, [2.75 - n * 0.05, 3.25, Z - 3.02 + n * 0.02], [half(20) - 0.35 - n * 0.05, 23, Z - half(20) + 0.05 + n * 0.02], 0.016, 5);

  // What turns: the string with its joints, and the table on the drill floor.
  const drill = thing(kit, (p) => {
    p.rod(P.zinc, [0, 2.6, 0], [0, head + 0.4, 0], 0.095, 14); for (let h = 4.6; h < head; h += 1.55) p.rod(P.dark, [0, h, 0], [0, h + 0.42, 0], 0.14, 12).rod(P.brass, [0, h + 0.42, 0], [0, h + 0.47, 0], 0.142, 12);
    p.rod(P.dark, [0, 3.2, 0], [0, 3.32, 0], 0.62, 28).rod(P.yellow, [0, 3.32, 0], [0, 3.36, 0], 0.55, 28).rod(P.dark, [0, 3.36, 0], [0, 3.62, 0], 0.3, 6, 0.24);
    for (let n = 0; n < 6; n++) { const a = n * Math.PI / 3; p.box(P.steel, [0.12, 0.1, 0.2], [Math.sin(a) * 0.44, 3.4, Math.cos(a) * 0.44], a); }
    for (const x of [-1, 1]) p.box(P.red, [0.12, 0.34, 0.3], [x * 0.17, head + 0.12, 0]).put(P.steel, new CylinderGeometry(0.3, 0.3, 0.07, 6), new Matrix4().makeTranslation(0, head + (x > 0 ? 0.34 : -0.08), 0));
    // Fins that keep the string in the middle: they show that it turns.
    for (let n = 0; n < 4; n++) for (let k = 0; k < 5; k++) p.put(P.orange, new BoxGeometry(0.06, 0.2, 0.05).translate(0.13, 6.15 + k * 0.17, 0), new Matrix4().makeRotationY(n * 1.571 + k * 0.28));
  });
  drill.position.z = Z; stage.scene.add(drill);
  // Warning light.
  const beacon = new Sprite(new SpriteMaterial({ name: 'halo', map: glowTexture(), color: 0xff4028, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 })); beacon.scale.setScalar(2.6); beacon.position.set(0, top + 2.46, Z); stage.scene.add(beacon);
  const lamp = thing(kit, (p) => { p.rod(P.red.under(3), [0, 0, 0], [0, 0.2, 0], 0.09, 12); }, false); lamp.position.set(0, top + 2.38, Z); stage.scene.add(lamp);
  stage.lamp([0, 5.2, 55.2], 0xff8a4a, 13);
  stage.each(({ time, eye, effects }) => {
    const running = !stage.game.powerOff;
    if (running) { drill.rotation.y = time * 4; if (Math.random() < 0.17 && Math.hypot(eye.x, eye.z - Z) < 55) effects.mist([(Math.random() - 0.5) * 1.7, 3.35, Z + (Math.random() - 0.5) * 1.7]); }
    beacon.visible = lamp.visible = running && time % 1.6 < 0.7;
  });
}
