import { Group, Mesh, type BufferGeometry } from 'three';
import { caged, drips, emergency, lagged, needles, props, RoomBatch, Side, split, tray, type Shared } from './ship-inside-kit';
import { chain, plateFloor } from './ship-inside-hold';
import { blend, cabin, corners, edge, frost, less, onWall, ramp, steel as plates, stripes, worn } from './ship-inside-tsl';
import type { Extra, Print } from './photos';
import type { Solid } from './solid';
import type { Stage } from './stage';
import { named } from './solid';
import { abs, If, max, min, select, smoothstep, step, vec2, vec3 } from './tsl';

// ---- Looks of the steel ----
const near = (p: Print) => { If(p.W.y.lessThan(16.42), () => corners(p, [-6.5, 6.6, 60.5], [6.5, 16.9, 68], 0.9, 0.55)); };
const cold = (p: Print) => { const { y } = p.W; frost(p, y.sub(15.2).mul(0.2).add(ramp(0.9, 0, y.negate().add(16.4)).mul(0.35)).sub(step(16.5, y).mul(0.45))); };
/** One band of colour for each deck, so the height reads at a glance; water beads and runs down between them. */
const BANDS = [[8.75, [0.3, 0.15, 0.03]], [11.75, [0.05, 0.15, 0.2]], [14.45, [0.27, 0.05, 0.03]]] as const;
const sides: Extra = (p) => {
  const { W, aN, albedo, rough } = p;
  plates(p, { coat: (coat) => { for (const [y, color] of BANDS) blend(coat, vec3(...color), step(y, W.y).mul(step(W.y, y + 0.16)).mul(step(aN.y, 0.6)).mul(0.85)); }, wide: 4.4, high: 2.7, low: 8.1, frame: 0.65, rust: 0.7, chips: 0.8, gloss: 0.28, deck: 8 });
  const c = onWall(p), bead = smoothstep(0.62, 0.7, worn(c.mul(8))), run = smoothstep(0.6, 0.66, worn(vec2(c.x.mul(5), c.y.mul(0.09)))).toVar(), where = smoothstep(0.4, 0.62, worn(c.mul(0.31).add(0.2))).mul(step(aN.y, 0.6)).toVar(); blend(rough, 0.07, max(bead.mul(0.8), run).mul(where)); less(albedo, run.mul(where).mul(0.25));
  cold(p); near(p); cabin(p, W.y.greaterThan(16.9));
};
const roof: Extra = (p) => { plates(p, { wide: 3, high: 2, low: 60, frame: 0.65, rust: 0.6 }); cold(p); If(p.W.y.greaterThan(17), () => { p.albedo.assign(vec3(0.33, 0.335, 0.31)); p.rough.assign(0.7); p.metal.assign(0); }); };
/** The noses of what she climbs are yellow. */
const ledges: Extra = (p) => {
  const { y } = p.W, top = min(min(abs(y.sub(8.6)).add(step(8.61, y).mul(9)), abs(y.sub(11.6)).add(step(11.61, y).mul(9))), abs(y.sub(14.3)));
  plates(p, { wide: 1.6, high: 1.5, low: 8.6, frame: 0.8, rust: 0.5, chips: 1.4, gloss: 0.35, deck: 5.6 }); stripes(p, step(top, 0.17).mul(step(p.aN.y, 0.5))); near(p);
};
const treads: Extra = (p) => {
  const { W, albedo, rough, metal } = p; plateFloor(p);
  const x = min(abs(W.x.sub(2)), min(abs(W.x.sub(4.4)), abs(W.x.sub(6)))), z = select(W.y.greaterThan(13), abs(W.z.sub(65)), abs(W.z.sub(66.4))), k = step(min(x, z), 0.13).mul(ramp(0.7, 0.5, worn(W.xz.mul(1.9)))).toVar(); blend(albedo, vec3(0.42, 0.26, 0.03), k.mul(0.9)); less(metal, k); blend(rough, 0.5, k);
};
const ribs: Extra = (p) => {
  const { albedo, rough, metal, lean, tint } = p, c = onWall(p), a = worn(c.mul(0.9)).toVar(), d = worn(c.mul(6.1)).toVar(), run = worn(vec2(c.x.mul(2.7), c.y.mul(0.12))), mixed = a.mul(0.5).add(d.mul(0.5)).toVar(), chip = max(edge.mul(smoothstep(0.4, 0.48, mixed)), smoothstep(0.67, 0.69, mixed)).toVar(), r = smoothstep(0.54, 0.72, run.mul(0.75).add(a.mul(0.35)));
  albedo.assign(tint.mul(a.mul(0.4).add(0.72))); metal.assign(0); lean.mulAssign(0.2); rough.assign(d.mul(0.2).add(0.34)); blend(albedo, albedo.mul(vec3(0.7, 0.4, 0.22)), r.mul(0.6)); blend(albedo, vec3(0.13, 0.05, 0.024), chip); blend(rough, 0.8, chip); cold(p);
};

/** The shaft from the catwalk up to the bridge. What she climbs has yellow noses and tread plate; everything else stays flat and grey. */
export function shaft(stage: Stage, s: Shared, walls: BufferGeometry): Group {
  const { room, steel, red, copper } = s, photo = room.photo.bind(room), group = new Group(), seen = () => group.visible;
  room.shade({ min: [2, 5, 66.4], max: [3.6, 11.6, 68] }, { min: [2, 5, 66.4], max: [6, 8.6, 68] }, { min: [4.4, 13.9, 65], max: [6, 14.3, 68] }, { min: [-6.5, 16.4, 49], max: [6.5, 17, 64] });
  const ledge = (x: number, y: number, z: number) => x > 1.95 && y < 14.35 && (z > 66.35 || (x > 4.35 && y > 13.85 && z > 64.95)) && !(z > 67.99 || x > 6.01);
  const parts = split(walls, (n, p) => n.y > 0.5 ? 'treads' : ledge(p.x, p.y, p.z) ? 'ledges' : n.y < -0.5 ? 'roof' : 'sides');
  const materials: Record<string, Solid> = {
    sides: photo('paint', { size: 2.2, tint: 0x88928f, paint: 1, metal: 0, extra: sides }), roof: photo('paint', { size: 2.2, tint: 0x6b6e68, paint: 1, metal: 0, extra: roof }),
    ledges: photo('paint', { size: 1.8, tint: 0x7d8c8c, paint: 1, metal: 0, extra: ledges }), treads: photo('diamond', { size: 0.62, tint: 0x9c9a8e, paint: 0.3, extra: treads }),
  };
  named('shaft wall:', materials); for (const [name, g] of Object.entries(parts)) { const m = stage.add(new Mesh(g, materials[name]!)); room.watch(m, () => group); }

  const b = new RoomBatch(), prop = props(s, b), port = new Side(b, s, 'x', 6.5, -1), star = new Side(b, s, 'x', -6.5, 1), fore = new Side(b, s, 'z', 60.5, 1), aft = new Side(b, s, 'z', 68, -1), rib = photo('paint', { size: 1.3, tint: 0x868f8a, paint: 1, metal: 0, extra: ribs });
  // Deep girders at each deck, flat enough to stay a wall, and frames with brackets between them.
  for (const y of [10.9, 13.6, 16.25]) for (const [w, u, l] of [[star, 64.25, 7.4], [fore, 0, 13], [aft, -2.4, 8]] as const) w.box(rib, u, y, l, 0.025, 0.14).box(rib, u, y, l, 0.2, 0.02, 0.13);
  for (const z of [61.7, 62.6, 63.7, 66.6, 67.5]) star.box(rib, z, 12.2, 0.014, 8.3, 0.1).box(rib, z, 12.2, 0.1, 8.3, 0.016, 0.1);
  for (let x = -3.6; x < 6.3; x += 0.8) fore.box(rib, x, 12.2, 0.014, 8.3, 0.1).box(rib, x, 12.2, 0.1, 8.3, 0.016, 0.1); for (const x of [-6, -5.2, -4.4, 0.6, 1.5]) aft.box(rib, x, 12.2, 0.014, 8.3, 0.1).box(rib, x, 12.2, 0.1, 8.3, 0.016, 0.1);
  for (const z of [61.4, 62.6, 63.8]) port.box(rib, z, 12.2, 0.014, 8.3, 0.1).box(rib, z, 12.2, 0.1, 8.3, 0.016, 0.1);
  for (const y of [10.88, 13.58]) for (let x = -3.6; x < 6.3; x += 1.6) b.cut(rib, [[0, y], [0.13, y], [0, y - 0.35]], 0.014, fore.at(x + 0.06, 0), [0, 0, 1], [0, 1, 0]);
  // Uptakes and cables that come up from the engine room in the far corner.
  b.block(s.tin, [-6.48, 9.3, 60.52], [-5.45, 16.4, 61.35]); for (let y = 9.4; y < 16.4; y += 1.05) { b.block(steel, [-6.49, y - 0.02, 60.5], [-5.41, y + 0.02, 61.39]); b.bolts(steel, [-6.4, y, 61.39], [-5.5, y, 61.39], 8, [0, 0, 1], 0.012); }
  for (let k = 0; k < 7; k++) b.box(s.dark, [0.7, 0.03, 0.06], [-5.96, 9.29, 60.68 + k * 0.09]);
  lagged(b, s, [[-4.95, 9.3, 60.85], [-4.95, 16.4, 60.85]], 0.2, 1.35); lagged(b, s, [[-4.4, 9.3, 60.8], [-4.4, 16.4, 60.8]], 0.12, 1.35, true);
  for (const x of [-4.95, -4.4]) b.pipe(x < -4.5 ? s.tin : s.lagging, [[x, 9.35, 60.82], [x, 9.1, 60.82], [x, 9.1, 60.5]], x < -4.5 ? 0.2 : 0.12, 0.2, 18);
  tray(b, s, star.at(63.15, 8.05, 0.02), star.at(63.15, 16.4, 0.02), [0, 0, 1], [1, 0, 0], 0.5, 9); tray(b, s, aft.at(-3.6, 8.05, 0.02), aft.at(-3.6, 16.4, 0.02), [1, 0, 0], [0, 0, -1], 0.35, 7);
  for (const [x, r, m] of [[-2.95, 0.05, red], [-2.77, 0.035, steel], [-2.64, 0.03, copper], [-2.48, 0.055, s.grey], [-2.3, 0.03, s.green]] as const) { aft.pipe(m, [[x, 8.02, 0.08], [x, 16.4, 0.08]], r); for (let y = 9; y < 16; y += 1.7) aft.box(steel, x, y, r * 2 + 0.05, 0.03, 0.13).rod(steel, [x, y + 0.6, 0.08], [x, y + 0.64, 0.08], r * 1.7, 14).rod(steel, [x, y + 0.65, 0.08], [x, y + 0.69, 0.08], r * 1.7, 14); }
  aft.valve(-2.95, 9.9, 0.07, 0.11, true).valve(-2.48, 12.9, 0.07, 0.11, true, steel).dial('bar', -2.7, 10.25, 0.09, 0.09).dial('temp', -2.7, 13.25, 0.09, 0.09);
  // The crew's ladder in its cage, on the wall that she does not climb.
  b.ladder(s.yellow, [-6.5, 8.4, 65.4], 7.9, Math.PI / 2, true); star.box(s.dark, 65.4, 8.3, 0.7, 0.05, 0.14);
  // Lettering, boxes with their cables, a loop of chain, a lamp on each level.
  aft.sign('deck-3', -0.9, 9.75, 0.62).sign('deck-4', -0.9, 12.55, 0.62).sign('deck-5', -0.9, 15.2, 0.62).sign('bridge', 1.05, 15.75, 0.2); port.sign('exit', 65, 10.4, 0.34).sign('exit', 63.2, 14.9, 0.34, 0.12);
  for (const [w, u, y] of [[aft, -5.3, 9.9], [port, 62, 12.4], [port, 62.1, 15], [star, 64.3, 12.4]] as const) { w.box(s.grey, u, y, 0.5, 0.7, 0.13).frame(s.dark, u, y, 0.46, 0.66, 0.012, 0.006, 0.13).box(steel, u + 0.18, y, 0.03, 0.1, 0.03, 0.13).sign('lights', u, y + 0.2, 0.04, 0.135, true).sign('volts', u - 0.03, y - 0.12, 0.14, 0.135); for (const k of [-0.15, -0.05, 0.05, 0.15]) w.gland(u + k, y + 0.38, 0.02, -1.6 + k, 0.05).gland(u + k, y - 0.4, 0.018, 0.5 + k, 0.04); }
  for (const y of [12.85, 13]) port.rod(y > 12.9 ? steel : s.rubber, [60.5, y, 0.12], [68, y, 0.12], 0.025, 10); chain(b, s, port.at(63, 13.9, 0.13), port.at(63.5, 13.9, 0.13), 0.6); prop('life-jacket', aft.at(-6.1, 9.7, 0.09), Math.PI, 0.9); prop('extinguisher', star.at(66.9, 8.9, 0.12), Math.PI / 2, 0.9); star.box(s.dark, 66.9, 8.86, 0.3, 0.04, 0.15);
  const warm = 0xffdcb2, lamp = (w: Side, u: number, y: number, out: [number, number, number], power: number, hers: number) => caged(s, b, w.at(u, y, 0.1), out, warm, power, hers);
  lamp(aft, -1.6, 10.55, [0, 0, -1], 9.5, 4.6); lamp(port, 63.2, 11.6, [-1, 0, 0], 9.5, 4.6); caged(s, b, aft.at(-1.6, 14.3, 0.1), [0, 0, -1], 0xf2ecdc, 9, 4.6); lamp(fore, -2.8, 12.6, [0, 0, 1], 9.5, 4.6); lamp(star, 62.2, 9.6, [1, 0, 0], 8, 4);
  caged(s, b, aft.at(-0.9, 19.2, 0.02), [0, 0, -1], 0xffdfb8, 7, 3.4); room.lamp([1, 18, 62], 0xffe4c4, 5);
  emergency(s, b, aft, 0.8, 10.9, 0x58d890, 14); emergency(s, b, aft, 0.8, 13.9, 0x58d890, 14); emergency(s, b, fore, 2, 15.5, 0xff6a40, 22);
  group.add(b.build(), needles(s, seen), drips(s, [[-4.4, 9, 60.62], [0.3, 13.55, 67.8], [4.6, 13.9, 65.2]], 5.6, seen)); return group;
}
