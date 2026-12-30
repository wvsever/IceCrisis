import { AdditiveBlending, CanvasTexture, CylinderGeometry, MathUtils, Matrix4, Mesh, MeshStandardMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, type Material, type Object3D } from 'three';
import type { Vent } from '../sim/level';
import type { V3 } from '../sim/solid';
import { glowTexture } from './effects';
import { drones } from './machines-drone';
import type { Stage } from './stage';
import { kitOf, PAINT, sign, thing, type Kit, type Sign } from './station-steel';
import { handwheel, ring } from './station-tower';

export { floorBelow } from './machines-drone';
const { damp } = MathUtils, P = PAINT;

/** Levers, valves, breakers, drones and steam grates. Runs after every other part, so it also draws the shared batches of the station. */
export function machines(stage: Stage, ice: Material) {
  const { game } = stage, { level } = game, kit = kitOf(stage), { solid, fine, flat } = kit, glow = glowTexture();
  const levers: { id: string; valve: boolean; turn: Object3D; lamp: MeshStandardMaterial; halo: SpriteMaterial; done: number }[] = [];
  for (const l of level.levers) {
    const face = l.id === 'breaker-mast' ? Math.PI : 0, turned = new Matrix4().makeRotationY(face).setPosition(...l.at), at = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z).premultiply(turned);
    for (const p of [solid, fine, flat]) p.at(...l.at, face);
    const lamp = new MeshStandardMaterial({ color: 0x180404, emissive: 0xff3b20, emissiveIntensity: 5 }), halo = new SpriteMaterial({ map: glow, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
    const turn = l.look === 'valve' ? valve(kit, l.id) : l.look === 'breaker' ? breaker(kit) : lever(kit, ice), high = l.look === 'lever' ? 1.45 : 1.95, side = l.look === 'lever' ? 0.3 : 0.48;
    // The status lamp: red while it runs, green when it is shut.
    if (l.look !== 'breaker') solid.rod(P.dark, [side, 0, 0.12], [side, high - 0.09, 0.12], 0.024, 8); fine.rod(P.dark, [side, high - 0.12, 0.12], [side, high - 0.075, 0.12], 0.1, 14).rod(P.dark, [side, high + 0.12, 0.12], [side, high + 0.15, 0.12], 0.1, 14); for (let n = 0; n < 4; n++) { const a = n * 1.571 + 0.785; fine.rod(P.dark, [side + Math.cos(a) * 0.088, high - 0.08, 0.12 + Math.sin(a) * 0.088], [side + Math.cos(a) * 0.088, high + 0.12, 0.12 + Math.sin(a) * 0.088], 0.007, 4); }
    const bulb = new Mesh(new CylinderGeometry(0.068, 0.068, 0.19, 14), lamp), shine = new Sprite(halo); bulb.applyMatrix4(at(side, high + 0.02, 0.12)); shine.applyMatrix4(at(side, high + 0.02, 0.12)); shine.scale.setScalar(0.95); stage.scene.add(bulb, shine);
    turn.applyMatrix4(turned); stage.add(turn); levers.push({ id: l.id, valve: l.look === 'valve', turn: turn.children[0]!, lamp, halo, done: 0 });
    stage.lamp([l.at[0] + side, l.at[1] + high + 0.3, l.at[2] - 0.3], 0xff6a40, 1.4, () => (game.levers.has(l.id) ? 0.15 : 1));
  }
  for (const p of [solid, fine, flat]) p.at();
  for (const v of level.vents) grate(kit, v);
  drones(stage, kit);
  stage.each(({ time, seconds, eye, effects }) => {
    for (const l of levers) { const on = game.levers.has(l.id); l.done = damp(l.done, on ? 1 : 0, 3.5, seconds); if (l.valve) l.turn.rotation.z = l.done * 9; else l.turn.rotation.x = -0.7 + l.done * 1.4; l.lamp.emissive.set(on ? 0x18d868 : 0xff2a14); l.halo.color.copy(l.lamp.emissive); l.halo.opacity = on ? 0.5 : 0.45 + Math.sin(time * 3) * 0.15; }
    level.vents.forEach((v, n) => { if (game.ventOpen(n) && Math.hypot(eye.x - v.at[0], eye.z - v.at[2]) < 45) effects.steam(v.at, v.size[0]); });
  });
  kit.flush();
}

/** A gate valve on a hot main that runs along Z. Returns the hand wheel; its child turns. */
function valve(kit: Kit, id: string): Object3D {
  const { solid, fine, flat } = kit, y = 0.52;
  solid.pipe(P.jacket, [[0, 0.02, 0.82], [0, y, 0.82], [0, y, 0.3]], 0.15).pipe(P.jacket, [[0, 0.02, -0.82], [0, y, -0.82], [0, y, -0.3]], 0.15);
  for (const k of [-1, 1]) { solid.rod(P.dark, [0, y, k * 0.2], [0, y, k * 0.26], 0.27, 20).rod(P.dark, [0, y, k * 0.27], [0, y, k * 0.33], 0.27, 20).rod(P.dark, [0, 0.02, k * 0.82], [0, 0.09, k * 0.82], 0.25, 18); for (let n = 0; n < 8; n++) { const a = n * 0.785 + 0.39; fine.rod(P.zinc, [Math.cos(a) * 0.225, y + Math.sin(a) * 0.225, k * 0.17], [Math.cos(a) * 0.225, y + Math.sin(a) * 0.225, k * 0.36], 0.021, 6); } fine.rod(P.orange, [0, y, k * 0.5], [0, y, k * 0.6], 0.184, 16); }
  solid.put(P.orange, new SphereGeometry(0.25, 18, 12).scale(0.95, 1.05, 0.9), new Matrix4().makeTranslation(0, y, 0)).rod(P.orange, [0, y, -0.2], [0, y, 0.2], 0.19, 18).rod(P.orange, [0, y + 0.1, 0], [0, y + 0.34, 0], 0.15, 16).rod(P.dark, [0, y + 0.34, 0], [0, y + 0.4, 0], 0.23, 18);
  for (const x of [-0.13, 0.13]) solid.box(P.orange, [0.05, 0.3, 0.09], [x, y + 0.52, 0]); solid.box(P.orange, [0.34, 0.09, 0.16], [0, y + 0.66, 0]).box(P.dark, [0.6, 0.06, 0.4], [0, 0.05, 0]); for (const x of [-0.2, 0.2]) solid.beam(P.dark, [x, 0.06, 0], [x * 0.5, 0.35, 0], 0.06);
  // The wheel leans towards her on a bevel gear.
  const c = Math.cos(0.9), s = Math.sin(0.9), hub: V3 = [0, 1.36, 0.12]; solid.rod(P.zinc, [0, hub[1] - s * 0.2, hub[2] - c * 0.2], hub, 0.04, 10).box(P.orange, [0.2, 0.18, 0.2], [0, 1.2, 0]);
  const name: Sign = id === 'valve-west' ? 'west' : id === 'valve-gantry' ? 'gantry' : 'north';
  solid.box(P.dark, [0.03, 0.95, 0.03], [-0.48, 0.47, 0.12]); fine.box(P.white, [0.5, 0.19, 0.012], [-0.48, 1.02, 0.12]); sign(kit, flat, name, [-0.48, 1.02, 0.112], [0, 0, -1], 0.48); sign(kit, flat, name, [-0.48, 1.02, 0.128], [0, 0, 1], 0.48); sign(kit, flat, 'gauge', [0.22, 0.98, -0.055], [0, 0, -1], 0.17); fine.rod(P.dark, [0.22, 0.98, -0.05], [0.22, 0.98, 0], 0.09, 14).rod(P.brass, [0.22, 0.9, -0.02], [0.12, 0.72, -0.02], 0.012, 5);
  const wheel = thing(kit, (p) => { handwheel(p, [0, 0, 0], [0, 0, 1], 0.4); ring(p, P.red, [0, 0, 0], [0, 0, 1], 0.4, 0.034, 28); p.rod(P.zinc, [0, 0, 0], [0, 0, 0.1], 0.05, 6); }), group = holder(wheel); wheel.position.set(...hub); wheel.rotation.x = -0.9; return group;
}
/** A breaker cabinet with a big handle at its side. */
function breaker(kit: Kit): Object3D {
  const { solid, fine, flat } = kit, front: V3 = [0, 0, -1];
  solid.box(P.dark, [0.74, 0.12, 0.3], [0, 0.06, 0.14]).box(P.green, [0.8, 1.5, 0.34], [0, 0.87, 0.14]).box(P.green, [0.86, 0.05, 0.42], [0, 1.645, 0.12]); fine.box(P.black, [0.7, 1.36, 0.006], [0, 0.88, -0.032]).box(P.green, [0.68, 1.34, 0.022], [0, 0.88, -0.042]);
  for (const y of [0.45, 1.3]) fine.rod(P.zinc, [-0.35, y - 0.05, -0.05], [-0.35, y + 0.05, -0.05], 0.018, 6); fine.box(P.zinc, [0.03, 0.16, 0.035], [0.27, 0.95, -0.065]); fine.bolts(P.zinc, [-0.33, 1.6, -0.03], [0.33, 1.6, -0.03], 5, front, 0.014);
  sign(kit, flat, 'volts', [0, 1.18, -0.056], front, 0.28); sign(kit, flat, 'cabinet', [0, 1.45, -0.056], front, 0.5); sign(kit, flat, 'louvre', [0, 0.42, -0.056], front, 0.42, 0.26); for (const x of [-0.17, 0.17]) sign(kit, flat, 'gauge', [x, 0.78, -0.056], front, 0.17);
  for (const x of [-0.25, 0, 0.2]) solid.rod(P.dark, [x, 1.66, 0.18], [x, 1.8, 0.18], 0.035, 8); solid.box(P.dark, [0.12, 0.34, 0.24], [0.45, 1.05, 0.1]).rod(P.zinc, [0.5, 1.05, 0.1], [0.62, 1.05, 0.1], 0.05, 12).rod(P.dark, [0.48, 1.2, 0.12], [0.48, 1.86, 0.12], 0.022, 8);
  const arm = thing(kit, (p) => { p.box(P.zinc, [0.035, 0.52, 0.06], [0, 0.24, 0]).rod(P.red, [0, 0.44, 0], [0, 0.72, 0], 0.036, 12).put(P.red, new SphereGeometry(0.055, 12, 8), new Matrix4().makeTranslation(0, 0.74, 0)); }); arm.position.set(0.6, 1.05, 0.1); return holder(arm);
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
