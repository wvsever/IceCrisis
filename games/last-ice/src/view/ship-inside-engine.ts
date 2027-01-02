import { BoxGeometry, CapsuleGeometry, CylinderGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, TorusGeometry, Vector2, type BufferGeometry } from 'three';
import type { V3 } from '../sim/solid';
import { caged, drips, emergency, lagged, needles, props, RoomBatch, Side, split, tray, tubes, type Shared } from './ship-inside-kit';
import { chain, hook, plateFloor } from './ship-inside-hold';
import { swarm } from './ship-inside-light';
import { blend, corners, edge, less, onFace, ramp, steel as plates, stripes, worn } from './ship-inside-tsl';
import type { Extra, Print } from './photos';
import { Solid, named } from './solid';
import type { Stage } from './stage';
import { abs, If, max, mix, select, smoothstep, step, vec2, vec3 } from './tsl';

// ---- Looks of the steel ----
const near = (p: Print) => { If(p.W.y.lessThan(5.59).and(p.W.z.lessThan(61.52)), () => corners(p, [-8, 1, 44], [8, 8.6, 61.5], 1.1, 0.5)).Else(() => corners(p, [-8, 5.6, 58], [8, 11, 68], 1, 0.55)); };
const sides: Extra = (p) => {
  const { W, aN, albedo, rough } = p;
  plates(p, { coat: (coat) => { coat.mulAssign(select(aN.y.lessThan(0.6).and(W.y.lessThan(2.5).or(W.y.greaterThan(5.55).and(W.y.lessThan(6.6)))), vec3(0.3, 0.42, 0.36), vec3(1))); }, wide: 4.8, high: 1.75, low: 1, frame: 0.8, rust: 0.55, chips: 0.9, gloss: 0.3 });
  // Oil mist settles on everything: darker and glossier towards the floor, sooty above the engines.
  const y = W.y.add(worn(vec2(W.x.add(W.z), W.y.mul(0.35)).mul(0.27)).sub(0.5).mul(2)).toVar(), low = ramp(2.8, 1, y).mul(step(aN.y, 0.6)).toVar(); albedo.mulAssign(mix(vec3(1), vec3(0.6, 0.48, 0.34), low.mul(0.8))); blend(rough, 0.18, low.mul(0.7)); less(albedo, smoothstep(6, 8, y).mul(0.5));
  stripes(p, smoothstep(5.38, 5.4, W.y).mul(step(W.y, 5.601)).mul(step(0.5, aN.z)).mul(step(abs(W.z.sub(61.5)), 0.02))); near(p);
};
const roof: Extra = (p) => { plates(p, { wide: 4, high: 2.2, low: 44, frame: 1.1, rust: 0.4, gloss: 0.4 }); p.albedo.mulAssign(vec3(0.6, 0.52, 0.42)); };
/** Stripes warn of the belt, the pistons and the edge. */
const floor: Extra = (p) => {
  const { W } = p, q = abs(vec2(abs(W.x).sub(4.5), W.z.sub(59.15))).sub(vec2(1.5, 1.65)).toVar(), d = max(q.x, q.y).toVar(); plateFloor(p);
  stripes(p, smoothstep(51.55, 51.57, W.z).mul(step(W.z, 52)).add(step(56, W.z).mul(ramp(56.45, 56.43, W.z)))); stripes(p, step(0, d).mul(step(d, 0.34))); near(p);
};
const catwalk: Extra = (p) => { plateFloor(p); stripes(p, ramp(61.86, 61.84, p.W.z)); near(p); };
/** The green of the engines: oil that ran down, paint gone at the edges. */
const cast: Extra = (p) => {
  const { W, albedo, rough, metal, lean, tint, grain } = p, c = onFace(p), a = worn(vec2(c.x.mul(1.3), c.y.mul(0.12))).toVar(), d = worn(c.mul(6)).toVar(), e = worn(c.mul(0.8).add(0.2)), k = smoothstep(0.5, 0.72, a.mul(0.35).add(e.mul(0.6)).add(grain.mul(0.1))).toVar(), mixed = d.mul(0.6).add(a.mul(0.4)).toVar(), chip = max(edge.mul(smoothstep(0.38, 0.48, mixed)), smoothstep(0.68, 0.7, mixed)).toVar();
  albedo.assign(tint.mul(d.mul(0.3).add(0.8))); lean.mulAssign(0.3); rough.assign(d.mul(0.15).add(0.3)); albedo.mulAssign(mix(vec3(1), vec3(0.42, 0.32, 0.2), k.mul(0.8))); blend(rough, 0.16, k.mul(0.7)); blend(albedo, vec3(0.17, 0.165, 0.155), chip.mul(0.85)); metal.assign(chip.mul(0.7)); albedo.mulAssign(smoothstep(1, 2.2, W.y).mul(0.35).add(0.65));
};

/** How far the engines have turned. They run down when the power is cut. */
interface Drive { angle: number; speed: number }

/** The engine room: two main engines let into the walls, pipes, switchboards. Warm, loud and oily. */
export function engine(stage: Stage, s: Shared, walls: BufferGeometry): Group {
  const { room, steel, dark, red, yellow, grey, copper } = s, photo = room.photo.bind(room), group = new Group(), seen = () => group.visible, { game } = stage;
  room.shade(...game.level.boxes.filter((b) => b.kind === 'piston'), { min: [-8, 0, 61.5], max: [8, 5.6, 68] }, { min: [6.75, 4.5, 44.6], max: [8, 6.2, 51] }, { min: [-8, 4.5, 44.6], max: [-6.75, 6.2, 51] });
  const drive: Drive = { angle: 0, speed: 1 }; stage.each(({ seconds }) => { drive.speed += ((game.powerOff ? 0 : 1) - drive.speed) * Math.min(1, seconds * 0.9); drive.angle += seconds * 7.5 * drive.speed; });
  const parts = split(walls, (n, p) => n.y > 0.5 ? (p.y > 5 ? 'catwalk' : 'floor') : n.y < -0.5 ? 'roof' : 'sides');
  const materials: Record<string, Solid> = {
    sides: photo('paint', { size: 2.2, tint: 0xaaa798, paint: 1, metal: 0, extra: sides }), roof: photo('paint', { size: 2.2, tint: 0x7d796c, paint: 1, metal: 0, extra: roof }),
    floor: photo('diamond', { size: 0.62, tint: 0xa39c8c, paint: 0.3, extra: floor }, true), catwalk: photo('diamond', { size: 0.62, tint: 0xa39c8c, paint: 0.3, extra: catwalk }),
  };
  named('engine wall:', materials); for (const [name, g] of Object.entries(parts)) { const m = stage.add(new Mesh(g, materials[name]!)); room.watch(m, () => group, name === 'floor' ? 1 : undefined); }

  const b = new RoomBatch(), prop = props(s, b), left = new Side(b, s, 'x', 8, -1), right = new Side(b, s, 'x', -8, 1), fore = new Side(b, s, 'z', 44, 1), front = new Side(b, s, 'z', 61.5, -1), aft = new Side(b, s, 'z', 68, -1);
  const rib = s.paint(0x8f8d7e, 1.4), panel = s.paint(0x8d988e, 1.2);
  mainEngine(stage, group, b, s, left, 1, drive, seen); mainEngine(stage, group, b, s, right, 2, drive, seen);
  pressRim(b, s, [-6, 57.5, -3, 60.8]); pressRim(b, s, [3, 57.5, 6, 60.8]);

  // Deep beams with holes under the ceiling.
  for (let z = 45; z < 60.4; z += 2.2) { b.cut(rib, [[-7.98, 7.4], [7.98, 7.4], [7.98, 8], [-7.98, 8]], 0.016, [0, 0, z], [1, 0, 0], [0, 1, 0], Array.from({ length: 15 }, (_, k) => [-7 + k, 7.7, 0.17, 0.13])); b.block(rib, [-8, 7.385, z - 0.1], [8, 7.405, z + 0.12]); }
  for (const x of [-2.4, 2.4]) b.block(rib, [x - 0.01, 7.25, 44], [x + 0.01, 8, 60.4]).block(rib, [x - 0.13, 7.23, 44], [x + 0.13, 7.255, 60.4]);
  // Where the ceiling ends at the shaft: a shallow edge beam, so that the view up the shaft stays open; the ducts end in grilles.
  b.box(rib, [15.96, 0.45, 0.02], [0, 7.775, 60.47]).box(rib, [15.96, 0.025, 0.16], [0, 7.55, 60.42]); b.rod(dark, [3.75, 6.9, 60.2], [3.75, 6.9, 60.23], 0.37, 26); for (let k = -5; k <= 5; k++) { const l = Math.sqrt(0.36 ** 2 - (k * 0.06) ** 2) * 2; b.box(steel, [l, 0.012, 0.03], [3.75, 6.9 + k * 0.06, 60.245]); }
  // Fresh air: a round duct of spiral seams with outlets, and a square one.
  b.rod(s.tin, [3.75, 6.9, 44], [3.75, 6.9, 60.2], 0.36, 26); for (let z = 44.4; z < 60.2; z += 0.62) b.rod(s.tin, [3.75, 6.9, z], [3.75, 6.9, z + 0.025], 0.375, 26); for (let z = 46; z < 60; z += 3.1) { b.rod(steel, [3.75, 6.9, z - 0.03], [3.75, 6.9, z + 0.03], 0.4, 26); for (const x of [3.35, 4.15]) b.rod(steel, [x, 6.9, z], [x, 7.6, z], 0.01, 5); }
  for (const z of [47.6, 53.2, 58.4]) { b.pipe(s.tin, [[3.75, 6.75, z], [3.75, 6.35, z]], 0.17, 0.1, 18); b.rod(dark, [3.75, 6.33, z], [3.75, 6.36, z], 0.2, 18); }
  lagged(b, s, [[-3.7, 6.95, 44], [-3.7, 6.95, 59.6], [-3.7, 7.95, 59.6]], 0.27, 1.2); lagged(b, s, [[-4.45, 7.12, 44], [-4.45, 7.12, 58.8], [-7.7, 7.12, 58.8], [-7.7, 5.9, 58.8], [-8, 5.9, 58.8]], 0.14, 1.4, true); lagged(b, s, [[-3.08, 6.98, 44], [-3.08, 6.98, 56.4], [-1.7, 6.98, 56.4], [-1.7, 7.9, 56.4]], 0.11, 1.5);
  // Dense layers of pipes, each bent to its own place, with flanges, valves and hangers.
  const kinds = [grey, steel, copper, s.white, s.tin, s.green, dark];
  [[-2.75, 7.1, 0.06], [-2.58, 6.98, 0.04], [-2.05, 7.05, 0.075], [1.75, 7.05, 0.07], [1.92, 6.95, 0.035], [2.1, 7.08, 0.05], [2.62, 7.0, 0.085], [2.85, 7.12, 0.045], [3.05, 6.95, 0.035], [4.72, 7.05, 0.09], [4.95, 6.95, 0.045], [5.1, 7.08, 0.045], [5.35, 6.98, 0.06], [-5.1, 7.05, 0.06], [-5.3, 6.95, 0.04]].forEach(([x, y, r], k) => { const m = kinds[(k * 3 + 1) % 7]!, turn = 50 + ((k * 2.7) % 9), to = x! + (k % 2 ? 0.16 : -0.14) * 0.6; b.pipe(m, [[x!, y!, 44], [x!, y!, turn], [to, y! - 0.02, turn + 0.25], [to, y! - 0.02, 60.4]], r!, r! * 2.5, 14); for (let z = 46.2 + (k % 3); z < 60; z += 4.3) if (Math.abs(z - turn) > 0.6) { const u = z > turn ? to : x!, v = z > turn ? y! - 0.02 : y!; b.rod(steel, [u, v, z], [u, v, z + 0.04], r! * 1.7, 14).rod(steel, [u, v, z + 0.055], [u, v, z + 0.095], r! * 1.7, 14); } });
  for (let z = 45.6; z < 60; z += 2.2) for (const [x0, x1] of [[-5.5, -2.5], [1.6, 3.2], [4.5, 5.6]] as const) { b.box(steel, [x1 - x0, 0.05, 0.05], [(x0 + x1) / 2, 6.86, z]); for (const x of [x0 + 0.03, x1 - 0.03]) b.rod(steel, [x, 6.86, z], [x, 7.6, z], 0.01, 5); }
  tray(b, s, [0.75, 7.12, 44], [0.75, 7.12, 60.4], [1, 0, 0], [0, 1, 0], 0.55, 10); tray(b, s, [-1.2, 7.2, 44], [-1.2, 7.2, 60.4], [1, 0, 0], [0, 1, 0], 0.35, 7);
  for (const [x, z] of [[0.9, 47], [0.6, 52.4], [-1.1, 57]] as const) b.cable(s.rubber, [x, 7.15, z], [x + 0.5, 7.2, z + 1.4], 0.014, 0.35);

  // Fore wall: the frame of the door from the hold with its dogs, lettering, cabinets, a board with tools.
  fore.box(rib, -1.7, 2.75, 0.34, 3.8, 0.1).box(rib, 1.7, 2.75, 0.34, 3.8, 0.1).box(rib, 0, 4.58, 3.74, 0.34, 0.1).frame(steel, 0, 2.72, 3.12, 3.52, 0.05, 0.03, 0.1).sign('engine-room', 0, 5.15, 0.42).sign('noise', -2.25, 3.45, 0.28).sign('hot', 2.25, 3.45, 0.26);
  for (const e of [-1, 1]) for (const y of [1.5, 2.3, 3.1, 3.9]) fore.rod(steel, [e * 1.7, y, 0.1], [e * 1.7, y, 0.13], 0.05, 14).box(steel, e * 1.62, y, 0.26, 0.05, 0.02, 0.125).box(s.brass, e * 1.52, y, 0.08, 0.07, 0.02, 0.12);
  fore.cabinet(panel, -3.9, 1.15, 2.4, 2, 3).sign('volts', -3.9, 2.8, 0.24, 0.13).sign('switches', -4.7, 2.65, 0.42, 0.13).sign('switches', -3.1, 2.65, 0.42, 0.13); for (let k = 0; k < 9; k++) fore.gland(-4.9 + k * 0.25, 3.15, 0.02, -1.2 - (k % 3) * 0.2, 0.05);
  fore.box(red, 5.7, 2.2, 0.7, 0.7, 0.13).sign('fire', 5.7, 2.2, 0.26, 0.134); prop('extinguisher', fore.at(5, 1.6, 0.1), 0, 0.9); fore.box(steel, 5, 1.58, 0.36, 0.03, 0.2).box(steel, 5, 1.75, 0.36, 0.3, 0.012); prop('fire-alarm', fore.at(2.3, 2.5, 0), 0, 1.3);
  { const u = 3.7; fore.box(s.dark, u, 2.45, 1.5, 1.05, 0.02).frame(steel, u, 2.45, 1.54, 1.09, 0.03, 0.03); // the tool board: spanners by size, hammers, a saw
    for (let k = 0; k < 8; k++) { const h = 0.16 + k * 0.022, x = u - 0.64 + k * 0.085; fore.rod(s.chrome, [x, 2.86 - h, 0.035], [x, 2.86, 0.035], 0.006 + k * 0.0007, 6).ring(s.chrome, x, 2.875, 0.035, 0.014 + k * 0.001, 0.005, 12).ring(s.chrome, x, 2.85 - h, 0.035, 0.012 + k * 0.001, 0.005, 12); }
    for (let k = 0; k < 6; k++) { const x = u + 0.16 + k * 0.09; fore.rod(k % 2 ? red : yellow, [x, 2.72, 0.035], [x, 2.84, 0.035], 0.014, 8).rod(s.chrome, [x, 2.6 - k * 0.01, 0.035], [x, 2.72, 0.035], 0.0045, 6); }
    for (const [x, m] of [[u - 0.55, s.wood], [u - 0.32, red]] as const) fore.rod(m, [x, 2.02, 0.04], [x, 2.3, 0.04], 0.014, 8).box(steel, x, 2.33, 0.15, 0.045, 0.045, 0.02); fore.box(steel, u + 0.42, 2.2, 0.5, 0.07, 0.006, 0.03).box(s.wood, u + 0.68, 2.2, 0.1, 0.12, 0.025, 0.02);
    prop('wrench', fore.at(u - 0.05, 2.22, 0.05), [0, 0, 0.12], 0.95); prop('wrench', fore.at(u + 0.12, 2.24, 0.05), [0, 0, -0.1], 0.8); fore.box(steel, u, 1.86, 1.5, 0.02, 0.15); prop('oil-tin', fore.at(u + 0.5, 1.87, 0.08), 0.3, 0.9); prop('oil-tin', fore.at(u - 0.55, 1.87, 0.08), 1.5, 0.75); fore.rod(yellow, [u - 0.2, 1.87, 0.08], [u - 0.2, 2, 0.08], 0.035, 12).rod(copper, [u - 0.2, 2, 0.08], [u - 0.12, 2.14, 0.08], 0.006, 6); fore.cable(s.cloth, [u + 0.1, 1.86, 0.15], [u + 0.28, 1.86, 0.15], 0.03, 0.12); }
  for (const u of [-6.6, 6.6]) fore.box(rib, u, 4.4, 0.016, 6.8, 0.12).box(rib, u, 4.4, 0.24, 6.8, 0.02, 0.12);
  // Above the door: headers with a row of valves.
  for (const [y, r, m] of [[5.65, 0.09, grey], [5.95, 0.06, s.green], [6.15, 0.05, copper], [6.32, 0.04, steel]] as const) { fore.rod(m, [-7.9, y, 0.18], [7.9, y, 0.18], r, 16); for (let u = -6; u < 7; u += 2.4) fore.rod(steel, [u, y, 0.18], [u + 0.05, y, 0.18], r * 1.7, 14).box(steel, u + 0.6, y, 0.04, r * 2 + 0.05, 0.2); }
  for (let k = 0; k < 7; k++) { const u = -5.2 + k * 1.7; fore.pipe(kinds[k % 7]!, [[u, 5.65, 0.22], [u, 5.65, 0.42], [u, 6.7, 0.42], [u, 6.95, 0.6]], 0.045).valve(u, 6.1, 0.42, 0.11, true, k % 2 ? red : yellow).dial(k % 2 ? 'bar' : 'temp', u + 0.35, 6.62, 0.12, 0.08); }

  // Behind the belt: a mesh guard, the chain drive turning behind it, a grease line. Behind the pistons: a switchboard on one side, a manifold on the other.
  for (const w of [left, right]) {
    w.frame(yellow, 54, 1.75, 4, 1.3, 0.06, 0.12); for (const u of [52.95, 53.95, 54.95]) w.box(yellow, u, 1.75, 0.04, 1.3, 0.12); for (let k = 0; k < 31; k++) w.rod(steel, [52.1 + k * 0.125, 1.12, 0.115], [52.1 + k * 0.125, 2.36, 0.115], 0.004, 4); for (let k = 0; k < 10; k++) w.rod(steel, [52.05, 1.18 + k * 0.125, 0.115], [55.95, 1.18 + k * 0.125, 0.115], 0.004, 4);
    w.box(s.black, 54, 1.75, 3.9, 1.2, 0.008).sign('clear', 54, 2.72, 0.3).pipe(copper, [[52.2, 2.55, 0.06], [55.8, 2.55, 0.06]], 0.014); for (const u of [52.6, 53.6, 54.6, 55.6]) w.rod(s.brass, [u, 2.55, 0.06], [u, 2.63, 0.06], 0.02, 8);
    for (const u of [52.05, 55.95]) w.box(rib, u, 4.4, 0.016, 6.8, 0.13).box(rib, u, 4.4, 0.18, 6.8, 0.02, 0.13);
    // Sprockets that turn with the belt.
    const teeth = new CylinderGeometry(0.3, 0.3, 0.03, 28).rotateX(Math.PI / 2), wheels = new InstancedMesh(teeth, steel, 22); wheels.receiveShadow = true;
    group.add(swarm(stage, wheels, (k, m) => { const big = k < 2, c = k % 2 ? 54.95 : 53.05, a = drive.angle * 0.5 + k * 0.63; m.copy(w.matrix(c, 1.7, big ? 0.045 : 0.075)).multiply(new Matrix4().makeRotationZ(w === left ? -a : a)); if (!big) m.multiply(new Matrix4().makeTranslation(0.2, 0, 0)).multiply(new Matrix4().makeScale(0.16, 0.16, 1)); else m.multiply(new Matrix4().makeScale(1.15, 1.15, 1)); }, seen));
    const links = new InstancedMesh(new BoxGeometry(0.075, 0.03, 0.03), s.chrome, 60); group.add(swarm(stage, links, (k, m) => { const long = 1.9, around = 2 * long + 2 * Math.PI * 0.35; let t = ((k / 60) * around + drive.angle * 0.175) % around, u = 0, y = 0, a = 0; if (t < long) { u = -long / 2 + t; y = 0.35; } else if ((t -= long) < Math.PI * 0.35) { a = -t / 0.35; u = long / 2 - Math.sin(a) * 0.35; y = Math.cos(a) * 0.35; } else if ((t -= Math.PI * 0.35) < long) { u = long / 2 - t; y = -0.35; } else { t -= long; a = Math.PI - t / 0.35; u = -long / 2 - Math.sin(a) * 0.35; y = Math.cos(a) * 0.35; } m.copy(w.matrix(54 + (w === left ? u : -u), 1.7 + y, 0.075)).multiply(new Matrix4().makeRotationZ(a)); }, seen));
  }
  right.box(dark, 58.7, 1.08, 4.9, 0.16, 0.14);
  for (let k = 0; k < 6; k++) { const u = 56.7 + k * 0.8; right.cabinet(panel, u, 1.16, 0.79, 2.7); right.sign('switches', u, 3.2, 0.6, 0.126).sign('lights', u, 3.62, 0.055, 0.126, true); if (k % 2) right.sign('data', u, 2.6, 0.3, 0.126, true); for (let j = 0; j < 3; j++) right.gland(u - 0.2 + j * 0.2, 3.88, 0.02, -0.16, 0.05); }
  right.sign('volts', 58.7, 2.25, 0.24, 0.126); tray(b, s, right.at(56.6, 4.12, 0.02), right.at(61.4, 4.12, 0.02), [0, 1, 0], [1, 0, 0], 0.3, 7); right.box(s.rubber, 58.7, 1.004, 4.8, 0.008, 0.9);
  for (let k = 0; k < 7; k++) { const u = 56.7 + k * 0.7, m = kinds[k]!; left.pipe(m, [[u, 1, 0.08], [u, 4.6, 0.08], [u, 4.9, 0.3], [u, 6.8, 0.3], [u, 7.05, 0.6], [u, 7.05, 2.4]], 0.05).valve(u, k % 2 ? 2.15 : 2.65, 0.06, 0.12, true, k % 3 ? red : steel); left.rod(steel, [u, 3.2, 0.08], [u, 3.24, 0.08], 0.085, 14).rod(steel, [u, 3.25, 0.08], [u, 3.29, 0.08], 0.085, 14).dial(k % 2 ? 'bar' : 'temp', u, 3.62, 0.1, 0.09); }
  left.rod(steel, [56.2, 1.35, 0.07], [61.4, 1.35, 0.07], 0.075, 14).rod(grey, [56.2, 4.2, 0.08], [61.4, 4.2, 0.08], 0.065, 14).sign('steam', 58.8, 3.05, 0.22, 0.14);
  // The face below the catwalk: tanks with manholes and glowing sight glasses. Its top edge carries the stripes.
  front.box(rib, 0, 5.25, 15.8, 0.1, 0.14); for (let u = -7.2; u < 8; u += 1.2) { front.box(rib, u, 3.1, 0.014, 4.2, 0.1).box(rib, u, 3.1, 0.1, 4.2, 0.016, 0.1); b.cut(rib, [[0, 1], [0.14, 1], [0, 1.45]], 0.014, front.at(u + 0.05, 0), [0, 0, -1], [0, 1, 0]); }
  for (const u of [-6.6, 6.6]) { front.rod(grey, [u, 2.6, 0], [u, 2.6, 0.08], 0.42, 28).rod(steel, [u, 2.6, 0.08], [u, 2.6, 0.1], 0.33, 28).box(steel, u, 2.6, 0.3, 0.03, 0.04, 0.1); for (let k = 0; k < 14; k++) { const a = k * 0.4488, at: V3 = [u + Math.cos(a) * 0.375, 2.6 + Math.sin(a) * 0.375, 0.08]; front.bolts(steel, at, at, 1, 0.024); } }
  front.sign('tank', -4.2, 4.75, 0.2, 0.12).sign('tank-2', 4.2, 4.75, 0.2, 0.12).sign('fr-64', -1.8, 4.75, 0.2, 0.12);
  for (const [u, level] of [[-1.7, 0.7], [1.7, 0.35], [-0.5, 0.55]] as const) { front.rod(steel, [u, 1.6, 0.09], [u, 4.2, 0.09], 0.02, 10).valve(u, 1.75, 0.07, 0.07, true).valve(u, 4.05, 0.07, 0.07, true).box(dark, u + 0.16, 2.9, 0.1, 2, 0.05).box(s.glass, u + 0.16, 2.9, 0.05, 1.85, 0.02, 0.05).box(s.amber, u + 0.16, 1.98 + level * 0.92, 0.045, 1.84 * level, 0.02, 0.052).bolts(steel, [u + 0.12, 2.05, 0.05], [u + 0.12, 3.75, 0.05], 8, 0.01); for (let k = 0; k < 9; k++) front.box(s.white, u + 0.235, 2.1 + k * 0.2, 0.03, 0.006, 0.01, 0.04); }
  front.rod(steel, [-7.9, 1.25, 0.08], [7.9, 1.25, 0.08], 0.055, 14).rod(red, [-7.9, 1.42, 0.06], [7.9, 1.42, 0.06], 0.035, 10).rod(copper, [-7.9, 1.53, 0.05], [7.9, 1.53, 0.05], 0.018, 8); for (let u = -7; u < 7.5; u += 1.75) front.box(steel, u, 1.38, 0.03, 0.42, 0.12); front.valve(0.4, 1.25, 0.08, 0.1).dial('bar', 0.85, 1.95, 0.09, 0.04).dial('temp', 1.12, 1.95, 0.09, 0.04);
  // Along the walls of the catwalk.
  for (const w of [left, right]) { for (const [y, r, m] of [[7.55, 0.07, steel], [7.35, 0.05, red], [7.2, 0.035, copper]] as const) w.rod(m, [61.6, y, 0.08], [68, y, 0.08], r, 14); for (const u of [61.7, 63.3, 64.9, 66.5, 67.8]) w.box(rib, u, 6.8, 0.014, 2.4, 0.11).box(rib, u, 6.8, 0.1, 2.4, 0.016, 0.11); }
  left.cabinet(panel, 64.1, 5.65, 1.3, 1.4, 2).sign('switches', 63.8, 6.6, 0.32, 0.126).sign('exit', 65.7, 6.7, 0.28).sign('fr-64', 67.2, 6.7, 0.26); right.sign('volts', 63.4, 6.6, 0.26, 0.01);
  aft.sign('deck-2', -2.4, 7.1, 0.5); for (let u = -7.2; u < 8; u += 1.6) if (Math.abs(u + 2.4) > 0.9) aft.box(rib, u, 6.8, 0.014, 2.4, 0.09).box(rib, u, 6.8, 0.09, 2.4, 0.014, 0.09);
  // A chain hoist on its rail between the engines, its load chain swaying.
  { const x = 0.05, z = 49.4; b.girder(yellow, [x, 7.66, 44.3], [x, 7.66, 59.8], 0.24).box(yellow, [0.34, 0.36, 0.46], [x, 7.22, z]).box(dark, [0.24, 0.24, 0.3], [x + 0.28, 7.22, z]); for (const e of [-1, 1]) for (const f of [-1, 1]) b.rod(steel, [x + e * 0.1, 7.57, z + f * 0.13], [x + e * 0.03, 7.57, z + f * 0.13], 0.06, 14);
    const sway = new RoomBatch(true); chain(sway, s, [0, 0, 0], [0, -1.35, 0], 0, 0.045); hook(sway, s, [0, -1.38, 0]); const g = sway.build(); g.position.set(x, 7.02, z); group.add(g); stage.each(({ time }) => { g.rotation.set(Math.sin(time * 1.9) * 0.035, 0, Math.sin(time * 2.3 + 1) * 0.025); }); }
  // Lamps: hooded tubes over the way, small ones low on the walls, a green one over the way out.
  for (const [x, z] of [[-0.55, 46.4], [1.35, 51.4], [-0.55, 55], [1.35, 59.6]] as const) { tubes(s, b, [x, 6.75, z], 'x', 0xffdcb4, 17, 3, 1.4); b.box(s.white, [1.5, 0.02, 0.4], [x, 6.77, z]); for (const k of [-0.6, 0.6]) b.rod(steel, [x + k, 6.75, z], [x + k, 7.95, z], 0.01, 5); }
  for (const [w, u, y] of [[left, 56.1, 3.2], [right, 56.1, 3.2], [front, 0, 4.55], [aft, -5.2, 7.35], [aft, 4.6, 7.35]] as const) caged(s, b, w.at(u, y, 0.05), w === left ? [-1, 0, 0] : w === right ? [1, 0, 0] : [0, 0, -1], 0xffc890, 6, w === aft ? 3 : 0);
  // Lamps under the galleries of the engines light the crankcase doors.
  for (const w of [left, right]) for (const u of [46.2, 49.4]) { w.box(dark, u, 4.52, 1.1, 0.06, 0.12, 0.86).box(s.bulbs, u, 4.485, 1, 0.015, 0.05, 0.9); room.lamp(w.at(u, 4.35, 1), 0xffe2bc, 5); }
  // The heat of the turbochargers; a warning lamp that turns over the door.
  for (const e of [-1, 1]) room.lamp([e * 6.4, 5.7, 51.4], 0xff5a1c, 1.8, () => drive.speed);
  { const at: V3 = [0, 6.1, 44.75], glow = new Solid({ color: 0x3a1402, emissive: 0xff7a10, emissiveIntensity: 3, transparent: true, opacity: 0.85 }), eye = new Mesh(new BoxGeometry(0.02, 0.13, 0.1), s.chrome); fore.box(steel, 0, 5.98, 0.3, 0.03, 0.9).rod(dark, [0, 5.99, 0.75], [0, 6.03, 0.75], 0.11, 18); const dome = new Mesh(new CapsuleGeometry(0.085, 0.09, 6, 18), glow); dome.position.set(...at); eye.position.set(...at); group.add(dome, eye); room.beacon(at, 0xff7a18, 45, () => drive.speed > 0.3); stage.each(({ time }) => { eye.rotation.y = -time * 4.2; glow.emissiveIntensity = drive.speed * (2.2 + 1.6 * Math.sin(time * 4.2)); }); }
  emergency(s, b, front, 3, 4.9, 0xff6a40, 24); emergency(s, b, aft, 1, 7.4, 0x58d890, 12); emergency(s, b, fore, 0.9, 4.95, 0x58d890, 8);
  group.add(b.build(), needles(s, seen), drips(s, [[-3.08, 6.85, 53.4], [2.62, 6.9, 47.9], [6.9, 5, 49.2], [-6.9, 5, 46.6], [4.72, 6.9, 56.8], [-3.7, 6.7, 50.1]], 1, seen)); return group;
}

/** The flank of a six-cylinder diesel: crankcase flush with the wall; the camshaft turning in the open, push rods, rocker arms, heads, exhaust and turbocharger hang out above. */
function mainEngine(stage: Stage, group: Group, b: RoomBatch, s: Shared, w: Side, no: 1 | 2, drive: Drive, seen: () => boolean) {
  const { steel, chrome, copper, dark, grey } = s, paint = s.room.photo('paint', { size: 1.4, tint: 0x7f9a8c, paint: 1, round: true, metal: 0, extra: cast });
  const u0 = 44.8, pitch = 1.02, u1 = u0 + 6 * pitch, mid = (u0 + u1) / 2, long = u1 - u0;
  w.box(dark, mid, 1.2, long + 0.2, 0.4, 0.15).box(paint, mid, 2.95, long, 3.2, 0.05).box(paint, mid, 1.5, long, 0.12, 0.15).box(paint, mid, 2.74, long, 0.1, 0.13).box(paint, mid, 3.72, long, 0.08, 0.14);
  // The bed of the heads, stepped, on brackets.
  w.box(paint, mid, 4.7, long + 0.1, 0.26, 1.02).box(paint, mid, 4.5, long, 0.16, 0.6).box(paint, mid, 4.9, long, 0.16, 0.86); for (let k = 0; k <= 6; k++) b.cut(paint, [[0, 3.95], [0.14, 3.95], [0.95, 4.58], [0, 4.58]], 0.05, w.at(u0 + 0.03 + k * (long - 0.05) / 6, 0), no === 1 ? [-1, 0, 0] : [1, 0, 0], [0, 1, 0], [[0.22, 4.36, 0.1, 0.1]]);
  for (let k = 0; k < 6; k++) {
    const u = u0 + pitch * (k + 0.5);
    // Crankcase door with its nuts and a relief valve, camshaft cover, fuel pump.
    w.box(paint, u, 2.12, 0.8, 1, 0.05, 0.05).rod(paint, [u, 2.12, 0.1], [u, 2.12, 0.14], 0.3, 28).rod(steel, [u, 2.12, 0.14], [u, 2.12, 0.155], 0.12, 18).rod(dark, [u, 2.12, 0.15], [u, 2.12, 0.165], 0.05, 6); for (const y of [1.68, 2.56]) w.bolts(steel, [u - 0.34, y, 0.1], [u + 0.34, y, 0.1], 6, 0.022); for (const e of [-0.35, 0.35]) w.bolts(steel, [u + e, 1.85, 0.1], [u + e, 2.39, 0.1], 4, 0.022);
    w.box(paint, u, 3.22, 0.88, 0.74, 0.06, 0.05); for (const y of [2.92, 3.52]) w.bolts(steel, [u - 0.38, y, 0.11], [u + 0.38, y, 0.11], 5, 0.018); w.box(chrome, u, 3.22, 0.2, 0.025, 0.03, 0.11).box(s.brass, u + 0.2, 3.4, 0.16, 0.07, 0.004, 0.11);
    w.rod(steel, [u - 0.2, 3.8, 0.09], [u - 0.2, 4.3, 0.09], 0.06, 14).rod(paint, [u - 0.2, 3.9, 0.08], [u - 0.2, 4.12, 0.08], 0.08, 14); w.dial('temp', u + 0.22, 4.12, 0.085, 0.05);
    // Head with rocker cover, nuts, and the exhaust elbow. Fuel pipes run over it.
    w.box(paint, u, 5.24, 0.82, 0.52, 0.8, 0.06).box(steel, u, 5.51, 0.84, 0.03, 0.84, 0.05).rod(paint, [u, 5.62, 0.1], [u, 5.62, 0.62], 0.27, 22).box(paint, u, 5.58, 0.54, 0.14, 0.52, 0.1).rod(s.brass, [u, 5.88, 0.3], [u, 5.94, 0.3], 0.04, 8);
    for (const e of [-0.34, 0.34]) for (const o of [0.2, 0.72]) b.rod(steel, w.at(u + e, 5.52, o), w.at(u + e, 5.66, o), 0.02, 8).rod(steel, w.at(u + e, 5.525, o), w.at(u + e, 5.59, o), 0.045, 6);
    b.pipe(s.lagging, [w.at(u, 5.6, 0.28), w.at(u, 6.05, 0.28), w.at(u, 6.4, 0.5)], 0.1, 0.2, 14); w.pipe(copper, [[u - 0.42, 4.86, 0.9], [u - 0.42, 5.3, 0.92], [u - 0.42, 5.8, 0.7], [u - 0.1, 5.86, 0.5]], 0.011, 0.08, 7).pipe(chrome, [[u + 0.42, 4.86, 0.9], [u + 0.42, 5.4, 0.9], [u + 0.3, 5.6, 0.72]], 0.013, 0.08, 7);
    w.rod(steel, [u - 0.24, 5.3, 0.86], [u - 0.24, 5.3, 1.02], 0.05, 14).rod(steel, [u + 0.24, 5.3, 0.86], [u + 0.24, 5.3, 1.02], 0.05, 14).rod(chrome, [u - 0.34, 5.3, 1], [u + 0.34, 5.3, 1], 0.028, 12);
  }
  // Moving parts: the camshaft with its lobes, push rods and rocker arms.
  const turn = new Matrix4(), cams = new InstancedMesh(new CylinderGeometry(0.052, 0.052, 0.06, 18), steel, 12), rods = new InstancedMesh(new CylinderGeometry(0.014, 0.014, 0.36, 10), chrome, 12), arms = new InstancedMesh(new BoxGeometry(0.06, 0.07, 0.3), paint, 12), shaft = new Mesh(new CylinderGeometry(0.03, 0.03, long, 14).rotateZ(Math.PI / 2), chrome);
  const place = (k: number) => u0 + pitch * (Math.floor(k / 2) + 0.5) + (k % 2 ? 0.2 : -0.2), phase = (k: number) => drive.angle + [0, 4, 2, 5, 1, 3][Math.floor(k / 2)]! * 1.047 + (k % 2 ? 1.9 : 0) + no, lift = (k: number) => Math.max(0, Math.cos(phase(k)) - 0.2) ** 1.5 * 0.085;
  shaft.applyMatrix4(w.matrix(mid, 4.88, 1)); group.add(shaft); for (const m of [cams, rods, arms]) m.receiveShadow = true;
  group.add(swarm(stage, cams, (k, m) => { m.copy(w.matrix(place(k), 4.88, 1)).multiply(turn.makeRotationX(-phase(k))).multiply(new Matrix4().makeTranslation(0, 0.03, 0)).multiply(new Matrix4().makeRotationZ(Math.PI / 2)); }, seen), swarm(stage, rods, (k, m) => { m.copy(w.matrix(place(k), 5.12 + lift(k), 1.01)); }, seen), swarm(stage, arms, (k, m) => { m.copy(w.matrix(place(k), 5.33 + lift(k) * 0.5, 0.93)).multiply(turn.makeRotationX(-lift(k) * 4)); }, seen));
  w.rod(steel, [u0, 4.42, 0.12], [u1, 4.42, 0.12], 0.03, 10).rod(copper, [u0, 5.02, 0.95], [u1, 5.02, 0.95], 0.02, 10).rod(s.red, [u0, 4.6, 1.05], [u1, 4.6, 1.05], 0.022, 10).rod(s.yellow, [u0, 4.52, 0.95], [u1, 4.52, 0.95], 0.016, 8);
  lagged(b, s, [w.at(u0 - 0.1, 6.6, 0.55), w.at(u1 - 0.1, 6.6, 0.55)], 0.29, pitch); lagged(b, s, [w.at(u0 - 0.2, 7.2, 0.4), w.at(u1 + 0.4, 7.2, 0.4)], 0.16, 1.3, true);
  w.sign(no === 1 ? 'me-1' : 'me-2', mid, 4.71, 0.17, 1.024);
  // Turbocharger at the end: a cast snail whose edges glow, an air filter of many plates, and the way up for the exhaust.
  const t = 51.4, y = 5.75, o = 0.6, along = (m: BufferGeometry | TorusGeometry, z: number) => [m, new Matrix4().setPosition(...w.at(t + z, y, o))] as const, iron = s.paint(0x5c5650, 0.8), put = (m: Parameters<RoomBatch['put']>[0], g: BufferGeometry, z: number) => b.put(m, ...along(g, z));
  put(iron, new TorusGeometry(0.4, 0.21, 18, 36), 0); put(iron, new CylinderGeometry(0.3, 0.42, 0.3, 28).rotateX(Math.PI / 2), 0.26); put(steel, new CylinderGeometry(0.45, 0.45, 0.05, 32).rotateX(Math.PI / 2), -0.2); put(iron, new CylinderGeometry(0.32, 0.32, 0.34, 28).rotateX(Math.PI / 2), -0.36);
  for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; b.put(steel, new CylinderGeometry(0.022, 0.022, 0.05, 6).rotateX(Math.PI / 2), new Matrix4().setPosition(...w.at(t - 0.24, y + Math.sin(a) * 0.41, o + Math.cos(a) * 0.41))); }
  put(grey, new LatheGeometry([[0.26, 0], [0.5, 0.02], [0.52, 0.06], [0.52, 0.6], [0.5, 0.64], [0, 0.66]].map(([r, h]) => new Vector2(r, h)), 32).rotateX(Math.PI / 2), 0.42); for (let k = 0; k < 11; k++) put(dark, new TorusGeometry(0.522, 0.012, 6, 32), 0.5 + k * 0.045);
  const glow = new Mesh(new TorusGeometry(0.36, 0.014, 8, 36), stage.hot); glow.position.set(...w.at(t - 0.18, y, o)); group.add(glow);
  b.box(dark, [0.8, 0.3, 0.7], w.at(t + 0.1, 5.05, 0.45)); w.box(paint, t + 0.1, 4.72, 1, 0.45, 0.85);
  lagged(b, s, [w.at(u1 - 0.1, 6.6, 0.55), w.at(t - 0.36, 6.6, 0.55), w.at(t - 0.36, 6, 0.6)], 0.2); lagged(b, s, [w.at(t + 0.1, 6.1, 0.6), w.at(t + 0.1, 7.98, 0.6)], 0.26, 0.6);
}

/** Where a press rises from the floor: a rim. */
const pressRim = (b: RoomBatch, m: Shared, [x0, z0, x1, z1]: [number, number, number, number]) => { const y = 1.012, o = 0.06, bar = (min: V3, max: V3) => b.block(m.steel, min, max); bar([x0 - o, 1, z0 - o], [x1 + o, y + 0.02, z0]); bar([x0 - o, 1, z1], [x1 + o, y + 0.02, z1 + o]); bar([x0 - o, 1, z0], [x0, y + 0.02, z1]); bar([x1, 1, z0], [x1 + o, y + 0.02, z1]); };
