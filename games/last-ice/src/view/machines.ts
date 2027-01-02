import { AdditiveBlending, CanvasTexture, CylinderGeometry, MathUtils, Matrix4, Mesh, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, type Material, type Object3D } from 'three';
import type { Vent } from '../sim/level';
import type { V3 } from '../sim/solid';
import { glowTexture } from './effects';
import { drones } from './machines-drone';
import { Solid } from './solid';
import type { Stage } from './stage';
import { kitOf, PAINT, sign, thing, type Kit, type Sign } from './station-steel';
import { chain, facing, flange, gauge, louvre, needle, needleAt, tag, turned } from './station-gear';
import { cap, drips, icicles, saddle } from './station-snow';
import { handwheel, ring } from './station-tower';

export { floorBelow } from './machines-drone';
const { damp } = MathUtils, P = PAINT;
interface Needle { id: string; of: Object3D }

/** Levers, valves, breakers, drones and steam grates. Runs after every other part, so it also draws the shared batches of the station. */
export function machines(stage: Stage, ice: Material) {
  const { game } = stage, { level } = game, kit = kitOf(stage), { solid, fine, flat } = kit, glow = glowTexture();
  const needles: Needle[] = [], levers: { id: string; valve: boolean; turn: Object3D; lamp: Solid; halo: SpriteMaterial; done: number }[] = [];
  for (const l of level.levers) {
    const face = l.yaw ?? 0, turned = new Matrix4().makeRotationY(face).setPosition(...l.at), at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z).premultiply(turned);
    for (const p of [solid, fine, flat]) p.at(...l.at, face);
    const lamp = new Solid({ name: 'warning lamp', color: 0x180404, emissive: 0xff3b20, emissiveIntensity: 5 }), halo = new SpriteMaterial({ name: 'halo', map: glow, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
    const turn = l.look === 'valve' ? valve(kit, l.id, needles) : l.look === 'breaker' ? breaker(kit, l.id === 'breaker-mast' || l.id === 'breaker-stack' || l.id === 'breaker-ship') : lever(kit, ice), high = l.look === 'lever' ? 1.45 : 1.95, side = l.look === 'lever' ? 0.3 : 0.48;
    // The status lamp: red while it runs, green when it is shut.
    if (l.look !== 'breaker') solid.rod(P.dark, [side, 0, 0.12], [side, high - 0.09, 0.12], 0.024, 8); fine.rod(P.dark, [side, high - 0.12, 0.12], [side, high - 0.075, 0.12], 0.1, 14).rod(P.dark, [side, high + 0.12, 0.12], [side, high + 0.15, 0.12], 0.1, 14); for (let n = 0; n < 4; n++) { const a = n * 1.571 + 0.785; fine.rod(P.dark, [side + Math.cos(a) * 0.088, high - 0.08, 0.12 + Math.sin(a) * 0.088], [side + Math.cos(a) * 0.088, high + 0.12, 0.12 + Math.sin(a) * 0.088], 0.007, 4); }
    const bulb = new Mesh(new CylinderGeometry(0.068, 0.068, 0.19, 14), lamp), shine = new Sprite(halo); bulb.applyMatrix4(at(side, high + 0.02, 0.12)); shine.applyMatrix4(at(side, high + 0.02, 0.12)); shine.scale.setScalar(0.95); stage.scene.add(bulb, shine);
    turn.applyMatrix4(turned); stage.add(turn); levers.push({ id: l.id, valve: l.look === 'valve', turn: turn.children[0]!, lamp, halo, done: 0 });
    stage.lamp([l.at[0] + side, l.at[1] + high + 0.3, l.at[2] - 0.3], 0xff6a40, 1.4, () => (game.levers.has(l.id) ? 0.15 : 1));
  }
  for (const p of [solid, fine, flat]) p.at();
  for (const v of level.vents) grate(kit, v);
  drones(stage, kit); drips(kit, level.levers.filter((l) => l.look === 'valve').flatMap((l): [V3, number][] => [[[l.at[0], l.at[1] + 0.2, l.at[2] - 0.29], 0.2], [[l.at[0], l.at[1] + 0.28, l.at[2] + 0.5], 0.28], [[l.at[0] - 0.4, l.at[1] + 1.05, l.at[2] + 0.12], 1.05]]));
  stage.each(({ time, seconds, eye, effects }) => {
    for (const l of levers) { const on = game.levers.has(l.id); l.done = damp(l.done, on ? 1 : 0, 3.5, seconds); if (l.valve) l.turn.rotation.z = l.done * 9; else l.turn.rotation.x = -0.7 + l.done * 1.4; l.lamp.emissive.set(on ? 0x18d868 : 0xff2a14); l.halo.color.copy(l.lamp.emissive); l.halo.opacity = on ? 0.5 : 0.45 + Math.sin(time * 3) * 0.15; }
    // Pressure trembles while the pump runs, and sinks when the valve is shut.
    for (const n of needles) { const shut = levers.find((l) => l.id === n.id)!.done; n.of.children.forEach((c) => { c.rotation.z = needleAt((0.74 + Math.sin(time * 9.7) * 0.008 + Math.sin(time * 23) * 0.006) * (1 - shut) * kit.power.value); }); }
    level.vents.forEach((v, n) => { if (game.ventOpen(n) && Math.hypot(eye.x - v.at[0], eye.z - v.at[2]) < 45) effects.steam(v.at, v.size[0]); });
  });
  kit.flush(ice);
}

/** A gate valve on a hot main that runs along Z. Returns the hand wheel; its child turns. */
function valve(kit: Kit, id: string, needles: Needle[]): Object3D {
  const { solid, fine, flat } = kit, y = 0.52, O = P.orange, Z: V3 = [0, 0, 1], Y: V3 = [0, 1, 0], seed = id.length * 1.7;
  // The main in its jacket of sheet metal, with straps and seams, coming out of the snow and going back into it.
  solid.pipe(P.jacket, [[0, 0.02, 0.82], [0, y, 0.82], [0, y, 0.36]], 0.15, 0.3, 20).pipe(P.jacket, [[0, 0.02, -0.82], [0, y, -0.82], [0, y, -0.36]], 0.15, 0.3, 20);
  for (const k of [-1, 1]) {
    turned(solid, P.dark, [0, 0.0, k * 0.82], Y, [[0.27, 0], [0.27, 0.05], [0.24, 0.07], [0.17, 0.075], [0.165, 0.13], [0.15, 0.135]], 26); for (let n = 0; n < 6; n++) { const a = n * 1.047 + 0.3; fine.rod(P.zinc, [Math.cos(a) * 0.215, 0.06, k * 0.82 + Math.sin(a) * 0.215], [Math.cos(a) * 0.215, 0.095, k * 0.82 + Math.sin(a) * 0.215], 0.018, 6); }
    flange(solid, [0, y, k * 0.29], Z, 0.255, P.dark.worn(0.4), 12, 0.046); for (const h of [0.2, 0.3]) ring(fine, P.zinc, [0, h, k * 0.82], Y, 0.152, 0.007, 24); ring(fine, P.zinc, [0, y, k * 0.5], Z, 0.152, 0.008, 24); fine.rod(O, [0, y, k * 0.42], [0, y, k * 0.47], 0.158, 24).box(P.zinc, [0.03, 0.03, 0.045], [0.155, y + 0.02, k * 0.5]);
    saddle(kit, fine, [0, y, k * 0.4], [0, y, k * 0.72], 0.15, seed + k, 0.03, 0.85); icicles(kit, fine, [0, y - 0.255, k * 0.25], [0, y - 0.255, k * 0.33], 0.035, 0.2, seed + k); icicles(kit, fine, [0, y - 0.15, k * 0.38], [0, y - 0.15, k * 0.62], 0.06, 0.26, seed * 2 + k);
  }
  // Cast body with its ribs and raised letters, bonnet with bolts, yoke, thread and gear box.
  turned(solid, O, [0, y, 0], Z, [[0.17, -0.25], [0.18, -0.2], [0.215, -0.15], [0.25, -0.07], [0.258, 0], [0.25, 0.07], [0.215, 0.15], [0.18, 0.2], [0.17, 0.25]], 30); turned(solid, O, [0, y, 0], Y, [[0.2, 0], [0.2, 0.2], [0.17, 0.27], [0.165, 0.3], [0.235, 0.31], [0.24, 0.32], [0.24, 0.355], [0.23, 0.362]], 28);
  turned(solid, O, [0, y + 0.368, 0], Y, [[0.23, 0], [0.24, 0.008], [0.24, 0.04], [0.23, 0.048], [0.15, 0.055], [0.1, 0.1], [0.085, 0.16], [0.06, 0.17], [0.055, 0.19]], 28); for (let n = 0; n < 8; n++) { const a = n * 0.785 + 0.39, c = Math.cos(a) * 0.2, d = Math.sin(a) * 0.2; fine.rod(P.zinc, [c, y + 0.29, d], [c, y + 0.45, d], 0.013, 6).rod(P.zinc.worn(0.4), [c, y + 0.416, d], [c, y + 0.436, d], 0.025, 6).rod(P.zinc.worn(0.4), [c, y + 0.288, d], [c, y + 0.31, d], 0.025, 6); }
  for (const x of [-1, 1]) { solid.beam(O, [x * 0.1, y + 0.44, 0], [x * 0.105, y + 0.74, 0], 0.05, 0.085); solid.box(O, [0.02, 0.24, 0.13], [x * 0.225, y + 0.02, 0]); solid.beam(P.dark, [x * 0.24, 0.05, 0], [x * 0.12, 0.34, 0], 0.05, 0.12); } solid.box(P.dark, [0.62, 0.05, 0.42], [0, 0.035, 0]); fine.bolts(P.zinc, [-0.26, 0.06, -0.15], [0.26, 0.06, -0.15], 2, Y, 0.026).bolts(P.zinc, [-0.26, 0.06, 0.15], [0.26, 0.06, 0.15], 2, Y, 0.026);
  solid.rod(P.zinc, [0, y + 0.5, 0], [0, y + 0.8, 0], 0.028, 14); for (let n = 0; n < 13; n++) ring(fine, P.zinc, [0, y + 0.56 + n * 0.013, 0], Y, 0.029, 0.0045, 14); fine.box(P.dark, [0.16, 0.035, 0.05], [0, y + 0.66, 0]);
  turned(solid, O, [0, y + 0.7, 0], Y, [[0.09, 0], [0.13, 0.01], [0.135, 0.05], [0.115, 0.08], [0.115, 0.13], [0.07, 0.17], [0.001, 0.175]], 24); const c = Math.cos(0.9), s = Math.sin(0.9), hub: V3 = [0, 1.36, 0.12]; turned(solid, O, [0, hub[1] - s * 0.2, hub[2] - c * 0.2], [0, s, c], [[0.085, -0.06], [0.09, 0.04], [0.065, 0.055], [0.06, 0.075], [0.03, 0.08], [0.028, 0.2]], 20); for (let n = 0; n < 6; n++) { const a = n * 1.047; fine.rod(P.zinc, [Math.cos(a) * 0.112, y + 0.76, Math.sin(a) * 0.112], [Math.cos(a) * 0.112, y + 0.79, Math.sin(a) * 0.112], 0.013, 6); }
  // A thin bypass with its own small valve, and the pressure gauge on a bent brass pipe.
  fine.pipe(P.brass, [[0.16, y + 0.1, -0.2], [0.3, y + 0.1, -0.2], [0.3, y + 0.1, 0.2], [0.16, y + 0.1, 0.2]], 0.014, 0.05, 8); turned(fine, P.brass, [0.3, y + 0.1, 0], Z, [[0.015, -0.05], [0.03, -0.045], [0.03, 0.045], [0.015, 0.05]], 6); handwheel(fine, [0.39, y + 0.1, 0], [1, 0, 0], 0.045);
  fine.pipe(P.brass, [[0.12, y + 0.2, -0.13], [0.24, y + 0.2, -0.13], [0.24, 1.0, -0.05]], 0.012, 0.06, 8); const dial: V3 = [0.24, 1.08, -0.06], out: V3 = [0, 0.12, -1]; gauge(kit, fine, flat, dial, out, 0.105); const n = needle(kit, 0.105); n.applyMatrix4(facing([dial[0], dial[1] + 0.001, dial[2] - 0.008], out).premultiply(solid.frame)); kit.stage.scene.add(n); needles.push({ id, of: n });
  // Name plate on two posts, and the tags of everyone who has checked it.
  const name: Sign = id === 'valve-west' ? 'west' : id === 'valve-gantry' ? 'gantry' : 'north'; for (const x of [-0.62, -0.36]) solid.rod(P.zinc, [x, 0, 0.12], [x, 1.14, 0.12], 0.014, 7); fine.box(P.white, [0.5, 0.19, 0.014], [-0.49, 1.03, 0.12]); sign(kit, flat, name, [-0.49, 1.03, 0.111], [0, 0, -1], 0.48); sign(kit, flat, name, [-0.49, 1.03, 0.129], [0, 0, 1], 0.48); cap(kit, fine, 0.5, 0.03, [-0.49, 1.125, 0.12], seed, { lip: 0.05, thick: 0.02, ice: 1.4 }); fine.bolts(P.zinc, [-0.62, 1.03, 0.112], [-0.36, 1.03, 0.112], 2, [0, 0, -1], 0.012);
  tag(kit, fine, [0.13, 1.18, -0.07], 1); tag(kit, fine, [-0.125, 1.18, -0.06], 5); tag(kit, fine, [0.31, y + 0.09, -0.12], 3); chain(fine, P.zinc, [-0.1, 1.22, 0.02], [-0.36, 1.08, 0.12], 0.035, 0.25);
  // The wheel leans towards her on a bevel gear: cast, with bare metal where hands have held it.
  const wheel = thing(kit, (p) => {
    const R = P.red; p.put(R, new TorusGeometry(0.4, 0.027, 12, 56)); for (const [a, l] of [[0.5, 0.5], [2.1, 0.7], [3.9, 0.35], [5.1, 0.5]] as const) p.put(P.zinc.worn(0.38), new TorusGeometry(0.4, 0.0276, 12, 12, l), new Matrix4().makeRotationZ(a));
    turned(p, R, [0, 0, -0.03], Z, [[0.04, 0], [0.07, 0.01], [0.07, 0.05], [0.045, 0.07], [0.001, 0.072]], 18); p.rod(P.zinc, [0, 0, 0], [0, 0, 0.07], 0.024, 6); for (let k = 0; k < 5; k++) { const a = k * Math.PI * 0.4, C = Math.cos(a), S = Math.sin(a); p.beam(R, [C * 0.05, S * 0.05, 0], [C * 0.22, S * 0.22, -0.035], 0.045, 0.022).beam(R, [C * 0.22, S * 0.22, -0.035], [C * 0.39, S * 0.39, 0], 0.04, 0.022); }
  }), group = holder(wheel); wheel.position.set(...hub); wheel.rotation.x = -0.9; return group;
}
/** A breaker cabinet with a big handle at its side. `open`: it stands in the snow and the wind. */
function breaker(kit: Kit, open: boolean): Object3D {
  const { solid, fine, flat } = kit, front: V3 = [0, 0, -1], G = open ? P.green.under(1) : P.green;
  solid.box(P.dark, [0.74, 0.12, 0.3], [0, 0.06, 0.14]).box(G, [0.8, 1.5, 0.34], [0, 0.87, 0.14]).box(G, [0.86, 0.04, 0.44], [0, 1.64, 0.11]).box(G, [0.86, 0.05, 0.015], [0, 1.615, -0.1]);
  // The door stands proud of the case, on hinges, with a seal, a pressed panel, a turning lock and a padlock.
  fine.box(P.rubber, [0.72, 1.38, 0.014], [0, 0.88, -0.034]).box(P.green, [0.7, 1.36, 0.03], [0, 0.88, -0.05]).box(P.green, [0.62, 0.5, 0.012], [0, 0.45, -0.068]); for (const y of [0.35, 0.88, 1.41]) fine.rod(P.zinc, [-0.362, y - 0.05, -0.05], [-0.362, y + 0.05, -0.05], 0.014, 8).box(P.zinc, [0.05, 0.08, 0.008], [-0.33, y, -0.068]);
  fine.rod(P.zinc, [0.28, 0.95, -0.06], [0.28, 0.95, -0.085], 0.03, 16).box(P.zinc, [0.024, 0.15, 0.02], [0.28, 0.92, -0.09]).box(P.brass, [0.05, 0.055, 0.022], [0.28, 0.77, -0.082]); ring(fine, P.zinc, [0.28, 0.81, -0.082], front, 0.018, 0.0045, 12); fine.bolts(P.zinc, [-0.31, 1.53, -0.063], [0.31, 1.53, -0.063], 4, front, 0.01).bolts(P.zinc, [-0.31, 0.23, -0.063], [0.31, 0.23, -0.063], 4, front, 0.01);
  fine.box(P.white, [0.3, 0.38, 0.008], [0, 1.18, -0.068]); sign(kit, flat, 'volts', [0, 1.18, -0.074], front, 0.28); fine.box(P.dark, [0.54, 0.17, 0.008], [0, 1.45, -0.068]); sign(kit, flat, 'cabinet', [0, 1.45, -0.074], front, 0.5); for (const [n, y] of [0.32, 0.56].entries()) louvre(fine, P.green, [0, y, -0.072], front, 0.44 - n * 0.02, 0.2);
  for (const [n, x] of [-0.17, 0.05].entries()) { gauge(kit, fine, flat, [x, 0.8, -0.105], front, 0.075, 0.45 + n * 0.22); fine.box(P.dark, [0.17, 0.17, 0.02], [x, 0.8, -0.072]); }
  // Small lights: phases, a fault that blinks, and one that comes on when all the others go out.
  for (const [n, t] of [P.green.light(), P.green.light(), P.green.light(), P.orange.light(0.4), P.red.light(0.9), P.red.emergency()].entries()) { const x = -0.3 + n * 0.045; turned(fine, P.zinc, [x, 1.345, -0.064], front, [[0.016, 0], [0.016, 0.01], [0.012, 0.012]], 12); fine.rod(t, [x, 1.345, -0.066], [x, 1.345, -0.084], 0.0105, 10); } fine.box(P.white, [0.13, 0.04, 0.004], [0.22, 1.345, -0.067]);
  // Cables come in from above through glands; one is spliced with tape. An earth strap goes to the floor.
  for (const [n, x] of [-0.25, -0.08, 0.09, 0.24].entries()) { turned(solid, P.dark, [x, 1.66, 0.18], [0, 1, 0], [[0.05, 0], [0.05, 0.02], [0.04, 0.025], [0.04, 0.05], [0.03, 0.06], [0.028, 0.09]], 12); solid.rod(n % 2 ? P.black : P.rubber, [x, 1.68, 0.18], [x + 0.02 * n, 1.95, 0.24], 0.022, 8).rod(n % 2 ? P.black : P.rubber, [x + 0.02 * n, 1.95, 0.24], [x + 0.02 * n, 1.97, 0.33], 0.022, 8); }
  fine.beam(P.brass, [-0.41, 0.3, 0.02], [-0.42, 0.02, -0.04], 0.03, 0.004); solid.rod(P.dark, [0.48, 1.24, 0.12], [0.48, 1.86, 0.12], 0.018, 8);
  // The switch at the side: a box with a slotted guide, ON and OFF, and the arm.
  solid.box(P.dark, [0.11, 0.36, 0.26], [0.45, 1.05, 0.1]); fine.bolts(P.zinc, [0.45, 1.2, -0.03], [0.45, 0.9, -0.03], 2, front, 0.012); solid.put(P.steel, new CylinderGeometry(0.2, 0.2, 0.014, 30, 1, false, -0.9, 1.8 + 0.0).rotateZ(Math.PI / 2), new Matrix4().makeTranslation(0.53, 1.05, 0.1)); solid.rod(P.zinc, [0.5, 1.05, 0.1], [0.635, 1.05, 0.1], 0.04, 16).rod(P.zinc.worn(0.4), [0.635, 1.05, 0.1], [0.655, 1.05, 0.1], 0.026, 6); fine.box(P.red, [0.115, 0.05, 0.06], [0.45, 1.19, -0.005]).box(P.green, [0.115, 0.05, 0.06], [0.45, 0.91, -0.005]);
  if (open) { cap(kit, solid, 0.86, 0.44, [0, 1.66, 0.11], 3, { lip: 0.12, thick: 0.05 }); icicles(kit, fine, [0.4, 0.87, -0.02], [0.5, 0.87, -0.02], 0.03, 0.16, 2); }
  const arm = thing(kit, (p) => { p.box(P.zinc, [0.03, 0.5, 0.055], [0, 0.23, 0]).box(P.zinc.worn(0.4), [0.036, 0.06, 0.07], [0, 0.4, 0]); turned(p, P.red, [0, 0.44, 0], [0, 1, 0], [[0.026, 0], [0.034, 0.02], [0.038, 0.1], [0.033, 0.2], [0.028, 0.25], [0.046, 0.28], [0.054, 0.315], [0.044, 0.35], [0.001, 0.362]], 18); for (let n = 0; n < 5; n++) ring(p, P.black, [0, 0.49 + n * 0.035, 0], [0, 1, 0], 0.037, 0.004, 14); }); arm.position.set(0.6, 1.05, 0.1); return holder(arm);
}
/** An old lever of the first crew, frozen into a stump of ice. */
function lever(kit: Kit, ice: Material): Object3D {
  const { solid, fine } = kit; solid.put(ice, new CylinderGeometry(0.27, 0.46, 0.7, 9, 3), new Matrix4().makeTranslation(0, 0.33, 0)); solid.box(P.rust, [0.36, 0.04, 0.42], [0, 0.7, 0]); for (const x of [-0.09, 0.09]) { solid.put(P.steel, new CylinderGeometry(0.17, 0.17, 0.025, 18, 1, false, 0, 7).rotateZ(Math.PI / 2), new Matrix4().makeTranslation(x, 0.82, 0)); fine.rod(P.zinc, [x * 1.3, 0.82, 0], [x * 1.6, 0.82, 0], 0.05, 6); }
  const arm = thing(kit, (p) => { p.box(P.steel, [0.05, 0.85, 0.075], [0, 0.42, 0]).rod(P.red, [0, 0.8, 0], [0, 1.08, 0], 0.042, 12); }); arm.position.set(0, 0.82, 0); return holder(arm);
}
/** The matrix of the outer group places the part; its child keeps its own turn. */
function holder(child: Object3D): Object3D { const g = child.clone(false); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.add(child); return g; }

/** A steam grate: slats over glowing heat in a frame with stripes. The stripes show how far the steam reaches. */
function grate(kit: Kit, v: Vent) {
  const { solid, fine, flat } = kit, [x, y, z] = v.at, w = v.size[0] - 0.24, l = Math.min(1, v.size[2] - 0.5), edge = v.size[2] / 2;
  fine.box(kit.heat, [w, 0.012, l], [x, y + 0.006, z]);
  for (let n = 0; n <= Math.round(w / 0.13); n++) solid.box(P.dark, [0.062, 0.03, l], [x - w / 2 + (n * w) / Math.round(w / 0.13), y + 0.026, z]);
  for (const k of [-1, 1]) { solid.box(P.steel, [w + 0.12, 0.045, 0.07], [x, y + 0.023, z + k * (l / 2 + 0.02)]); const wide = edge - l / 2 - 0.06; for (let n = 0; n < Math.ceil(w / 3); n++) { const s = w / Math.ceil(w / 3); sign(kit, flat, 'hazard', [x - w / 2 + (n + 0.5) * s, y + 0.014, z + k * (edge - wide / 2)], [0, 1, 0], s, wide); } fine.bolts(P.zinc, [x - w / 2, y + 0.045, z + k * (l / 2 + 0.02)], [x + w / 2, y + 0.045, z + k * (l / 2 + 0.02)], Math.round(w), [0, 1, 0], 0.018); }
}

let hazard: CanvasTexture | undefined;
/** Black and yellow stripes for things that move or bite. */
export function hazardTexture(): CanvasTexture {
  if (hazard) return hazard;
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d')!;
  x.fillStyle = '#b9922c'; x.fillRect(0, 0, 256, 64); x.fillStyle = '#17191a'; for (let n = -1; n < 5; n++) { x.beginPath(); x.moveTo(n * 64, 64); x.lineTo(n * 64 + 32, 64); x.lineTo(n * 64 + 80, 0); x.lineTo(n * 64 + 48, 0); x.fill(); }
  hazard = new CanvasTexture(c); hazard.colorSpace = SRGBColorSpace; return hazard;
}
