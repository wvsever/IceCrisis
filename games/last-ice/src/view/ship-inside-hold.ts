import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, ConeGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, TorusGeometry, Matrix4 } from 'three';
import { MeshBasicNodeMaterial, NodeMaterial } from 'three/webgpu';
import type { Box, V3 } from '../sim/solid';
import { caged, drips, emergency, lagged, needles, props, RoomBatch, Side, split, tray, type Shared } from './ship-inside-kit';
import { blend, corners, edge, frost, less, onWall, ramp, steel as plates, stripes, worn, type Coat } from './ship-inside-tsl';
import { glowTexture } from './effects';
import type { Extra, Print } from './photos';
import { Solid, named } from './solid';
import type { Stage } from './stage';
import { abs, attribute, cameraProjectionMatrix, cameraWorldMatrix, float, fract, fwidth, length, max, min, mix, positionGeometry, positionView, select, sign, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4, type N } from './tsl';

// ---- Looks of the steel ----
const near = (p: Print) => corners(p, [-8, 1, 14], [8, 8.4, 40], 1.1, 0.5);
const chill = (p: Print) => { const { W } = p; frost(p, float(0.95).sub(length(max(abs(W.xz.sub(vec2(0, 27))).sub(vec2(4, 5)), 0)).mul(0.55)).sub(max(0, W.y.negate().add(7.2)).mul(0.8))); };
/** Dark paint below, light above, a worn line between them. */
const two: Coat = (coat, { W, aN }) => {
  const wall = step(aN.y, 0.6).toVar(), line = W.y.sub(2.62).add(worn(vec2(W.x.add(W.z), 0.3).mul(0.7)).sub(0.5).mul(0.02)).toVar();
  coat.mulAssign(mix(vec3(1), mix(vec3(0.36, 0.44, 0.46), vec3(1), smoothstep(-0.006, 0.006, line)), wall)); blend(coat, vec3(0.3, 0.27, 0.2), ramp(0.035, 0.03, abs(line)).mul(step(0.45, worn(W.zy.mul(1.7).add(W.xx)))).mul(wall));
};
const sides: Extra = (p) => {
  const { W, aN, albedo, rough, grain } = p; plates(p, { coat: two, wide: 6, high: 2.33, low: 1, gloss: 0.4 });
  const low = ramp(1.9, 0.95, W.y.add(grain.sub(0.5).mul(1.4))).mul(step(aN.y, 0.6)).toVar(); less(albedo, low.mul(0.35)); blend(rough, 0.16, low.mul(0.7)); chill(p); near(p);
};
const roof: Extra = (p) => { plates(p, { wide: 4, high: 2, low: 14, rust: 0.6, gloss: 0.45 }); chill(p); };
const passage: Extra = (p) => {
  plates(p, { coat: (coat, { W, aN }) => { coat.mulAssign(select(W.y.lessThan(2.2).and(aN.y.lessThan(0.6)), vec3(0.4, 0.5, 0.46), vec3(1))); }, wide: 2, high: 1.7, low: 1, frame: 0.6, rust: 0.55, chips: 0.8, gloss: 0.3 });
  const c = onWall(p); blend(p.rough, 0.08, smoothstep(0.6, 0.72, worn(c.mul(9))).mul(smoothstep(0.45, 0.6, worn(c.mul(0.7)))));
};
/** Diamond plate laid in sheets, oily and polished by boots. */
export const plateFloor: Extra = ({ W, albedo, rough, metal, shade, lean }) => {
  const a = worn(W.xz.mul(0.05).add(0.3)), b = worn(W.xz.mul(0.23)).toVar(), c = worn(W.xz.mul(1.7)).toVar(), d = worn(W.xz.mul(6).add(0.2)).toVar(), e = abs(fract(W.xz.div(2).add(0.5)).sub(0.5)).mul(2).oneMinus().toVar(), l = min(e.x, e.y).toVar(), wide = fwidth(W.x).add(fwidth(W.z)).toVar();
  less(shade, smoothstep(0.004, wide.add(0.009), l).oneMinus().mul(0.85)); const bolt = smoothstep(0.02, wide.mul(0.5).add(0.022), length(e.sub(0.09))).oneMinus().toVar(); blend(albedo, vec3(0.2), bolt); less(lean, bolt);
  albedo.mulAssign(c.mul(0.7).add(0.75)); const rust = smoothstep(0.55, 0.72, b.mul(0.45).add(c.mul(0.35)).add(d.mul(0.2)).add(ramp(0.1, 0, l).mul(0.12))).toVar(); blend(albedo, vec3(0.1, 0.045, 0.022).mul(d.add(0.5)), rust.mul(0.75)); less(metal, rust); blend(rough, 0.8, rust);
  const level = a.mul(0.5).add(b.mul(0.34)).add(c.mul(0.14)).add(d.mul(0.02)).toVar(), slick = smoothstep(0.5, 0.56, level).toVar(), pool = smoothstep(0.575, wide.mul(0.02).add(0.582), level).toVar();
  albedo.mulAssign(mix(vec3(1), vec3(0.42, 0.36, 0.3), slick)); blend(rough, 0.24, slick.mul(0.8)); blend(albedo, vec3(0.008, 0.006, 0.004), pool.mul(0.94)); less(metal, pool); blend(rough, 0.05, pool); less(lean, pool.mul(0.9)); blend(shade, 1, pool);
};
const passageFloor: Extra = (p) => { plateFloor(p); stripes(p, smoothstep(43.55, 43.6, p.W.z).add(ramp(40.35, 40.3, p.W.z))); };
/** Water stands in the hollows of the plates, calm enough to mirror the lamps; the snow that fell through the hatch lies in the middle. */
const floor: Extra = (p) => {
  const { W, albedo, rough, metal, shade, lean } = p, at = W.xz, a = worn(at.mul(0.043).add(0.2)).toVar(), b = worn(at.mul(0.19)).toVar(), c = worn(at.mul(0.9)).toVar(), d = worn(at.mul(4.1)).toVar();
  const s = vec2(2.4, 3), f = fract(at.div(s)).sub(0.5).mul(s).toVar(), e = s.mul(0.5).sub(abs(f)).toVar(), l = min(e.x, e.y).toVar(), wide = fwidth(W.x).add(fwidth(W.z)).toVar(); albedo.mulAssign(c.mul(0.5).add(0.95));
  const bead = smoothstep(0.012, wide.add(0.02), l).oneMinus(); lean.addAssign(select(e.x.lessThan(e.y), vec3(sign(f.x).negate(), 0, 0), vec3(0, 0, sign(f.y).negate())).mul(bead).mul(0.7).mul(l.div(-0.02).add(0.5)));
  const bare = smoothstep(0.5, 0.56, b.mul(0.3).add(c.mul(0.45)).add(d.mul(0.25))).toVar(); albedo.assign(mix(vec3(0.052, 0.066, 0.066).mul(d.mul(0.6).add(0.7)), albedo, bare)); metal.mulAssign(bare); rough.assign(mix(0.42, rough, bare)); lean.mulAssign(bare.mul(0.75).add(0.25));
  const rust = smoothstep(0.56, 0.72, a.mul(0.3).add(b.mul(0.3)).add(c.mul(0.25)).add(d.mul(0.15)).add(ramp(0.2, 0, l).mul(0.1))).toVar(); blend(albedo, vec3(0.105, 0.048, 0.026).mul(c.mul(0.7).add(d.mul(0.5)).add(0.4)), rust.mul(0.75)); rough.assign(mix(rough.mul(0.9), 0.8, rust)); less(metal, rust);
  // Old paint of the walkway.
  const lane = ramp(0.05, 0.04, abs(abs(W.x.add(1)).sub(1.6))).mul(step(0.47, c.mul(0.5).add(d.mul(0.5)))).mul(step(W.z, 39)).toVar(); blend(albedo, vec3(0.34, 0.24, 0.05), lane.mul(0.8)); less(metal, lane);
  const level = worn(at.mul(0.06).add(0.7)).mul(0.62).add(b.mul(0.32)).add(c.mul(0.055)).add(d.mul(0.005)).add(smoothstep(6, 8, abs(W.x)).mul(0.1)).sub(ramp(0.25, 0, l).mul(0.012)).toVar(), damp = smoothstep(0.42, 0.53, level).toVar(), pool = smoothstep(0.532, wide.mul(0.02).add(0.538), level).toVar();
  less(albedo, damp.mul(0.45)); blend(rough, 0.3, damp.mul(0.7)); blend(albedo, albedo.mul(0.25).add(vec3(0.004, 0.005, 0.005)), pool); blend(rough, 0.035, pool); less(metal, pool); less(lean, pool); blend(shade, 1, pool);
  const side = vec2(3.4, 4.4).sub(abs(at.sub(vec2(0.4, 27.4)))), heap = min(side.x, side.y).mul(0.5).add(a.sub(0.5).mul(2.4)).add(b.sub(0.5).mul(1.8)).add(c.sub(0.5).mul(1.3)).toVar(), lies = smoothstep(0, 0.5, heap.add(d.sub(0.5).mul(0.4))).toVar(), slush = smoothstep(-0.5, 0.05, heap).mul(lies.oneMinus()).toVar();
  blend(albedo, vec3(0.2, 0.25, 0.28), slush.mul(0.5)); blend(rough, 0.12, slush.mul(0.7)); blend(albedo, vec3(0.6, 0.67, 0.74).mul(c.mul(0.35).add(d.mul(0.15)).add(0.72)), lies.mul(0.94)); blend(rough, 0.92, lies); less(metal, lies); blend(shade, 1, lies); less(lean, lies);
  const soft = vec2(worn(at.mul(0.9).add(0.01)).sub(c), worn(W.zx.mul(0.7).add(0.4)).sub(0.5)).mul(1.1).add(vec2(d, worn(W.zx.mul(3.7))).sub(0.5).mul(0.4)).mul(lies).toVar(); lean.addAssign(vec3(soft.x, 0, soft.y)); near(p);
};
const ribs: Extra = (p) => {
  const { W, albedo, rough, metal, lean, tint } = p, coat = vec3(tint).toVar(); two(coat, p);
  const c = onWall(p), a = worn(c.mul(0.9).add(W.z.mul(0.1))).toVar(), d = worn(c.mul(6.1)).toVar(), run = worn(vec2(c.x.mul(2.7).add(W.z.mul(0.13)), c.y.mul(0.12))); albedo.assign(coat.mul(a.mul(0.4).add(0.75))); metal.assign(0); lean.mulAssign(0.2); rough.assign(d.mul(0.2).add(0.38));
  const r = smoothstep(0.52, 0.7, run.mul(0.75).add(a.mul(0.35))).toVar(), mixed = a.mul(0.5).add(d.mul(0.5)).toVar(), chip = max(edge.mul(smoothstep(0.4, 0.48, mixed)), smoothstep(0.66, 0.68, mixed)).toVar(); blend(albedo, albedo.mul(vec3(0.7, 0.4, 0.22)), r.mul(0.7)); blend(albedo, vec3(0.13, 0.05, 0.024), chip); blend(rough, 0.85, max(chip, r.mul(0.6))); chill(p);
};

/** Cargo hold and the passage to the engine room: dark, cold, ribbed. */
export function hold(stage: Stage, s: Shared, walls: BufferGeometry): Group {
  const { room, steel, dark, red, yellow } = s, photo = room.photo.bind(room), group = new Group(), seen = () => group.visible, box = (id: string) => stage.game.level.boxes.find((b) => b.id === id);
  // Freight and the gate stop the light of the lamps.
  room.shade(...[...stage.game.level.boxes.filter((b) => b.kind === 'container' && b.min[1] === 1), box('crate')].filter((b): b is Box => !!b));
  const parts = split(walls, (n, p) => p.z > 40.05 ? (n.y > 0.5 ? 'passage-floor' : 'passage') : n.y > 0.5 ? 'floor' : n.y < -0.5 ? 'roof' : 'sides');
  const paint = { size: 2.6, tint: 0x748487, paint: 1, metal: 0 };
  const materials: Record<string, Solid> = {
    sides: photo('paint', { ...paint, extra: sides }), roof: photo('paint', { ...paint, tint: 0x77868a, extra: roof }), passage: photo('paint', { ...paint, tint: 0xa9ada0, extra: passage }),
    'passage-floor': photo('diamond', { size: 0.62, tint: 0x8b8a84, paint: 0.3, extra: passageFloor }, true), floor: photo('plates', { size: 2.3, tint: 0x9ba3a6, metal: 0.6, extra: floor }, true),
  };
  named('hold wall:', materials); for (const [name, g] of Object.entries(parts)) { const m = stage.add(new Mesh(g, materials[name]!)); room.watch(m, () => group, name.endsWith('floor') ? 1 : undefined); }
  const b = new RoomBatch(), prop = props(s, b), rib = photo('paint', { ...paint, size: 1.3, tint: 0x788887, extra: ribs });
  const ice = room.dress(new Solid({ color: 0xa8c4cc, roughness: 0.12, transparent: true, opacity: 0.72, emissive: 0x0c1a20 }));
  for (const dir of [-1, 1] as const) {
    const w = new Side(b, s, 'x', dir * 8, dir > 0 ? -1 : 1), out: V3 = [-dir, 0, 0], up: V3 = [0, 1, 0];
    // Web frames every two metres, thin where she walks and with deep knees under the deck, with holes to save weight.
    const edge: [number, number][] = [[0.15, 1], [0.15, 4.55], [0.44, 5.05], [0.44, 6.35], [0.62, 6.7], [1.3, 7.5], [1.3, 7.98]];
    for (let z = 15; z < 40; z += 2) {
      b.cut(rib, [[0, 1], ...edge, [0, 7.98]], 0.022, w.at(z, 0), out, up, [[0.075, 3.1, 0.032, 0.09], [0.075, 3.75, 0.032, 0.09], [0.22, 6.12, 0.1, 0.13], [0.3, 6.75, 0.13, 0.17], [0.42, 7.32, 0.19, 0.19], [0.85, 7.55, 0.15, 0.13], [0.2, 4.95, 0.055, 0.08]]);
      for (let k = 0; k + 1 < edge.length - 1; k++) b.beam(rib, w.at(z, edge[k]![1], edge[k]![0]), w.at(z, edge[k + 1]![1], edge[k + 1]![0]), Math.abs(edge[k]![1] - edge[k + 1]![1]) < 0.01 ? 0.18 : 0.02, 0.18);
      w.box(rib, z, 1.06, 0.36, 0.12, 0.15).bolts(steel, [z - 0.13, 1.12, 0.1], [z + 0.13, 1.12, 0.1], 2, 0.02);
      if (z < 39) { w.box(rib, z + 1, 5.6, 0.016, 4.7, 0.1).box(rib, z + 1, 5.6, 0.09, 4.7, 0.014, 0.1); }
    }
    // Longitudinal bulb bars between the frames.
    for (let y = 1.72; y < 7.4; y += 0.7) w.box(rib, 27, y, 26, 0.014, 0.1).box(rib, 27, y - 0.012, 26, 0.034, 0.022, 0.09);
    // Lashing rail with rings, chains and straps on it.
    w.rod(steel, [14.2, 2, 0.13], [39.8, 2, 0.13], 0.02, 10);
    for (let z = 14.5; z < 40; z += 1) w.box(steel, z, 2, 0.04, 0.09, 0.13);
    for (const [z, k0] of dir < 0 ? [[17.4, 4], [21.4, 2], [35.4, 5]] as const : [[24.4, 3], [31.4, 4], [37.4, 3]] as const) for (let k = 0; k < k0; k++) { const x = z + k * 0.17; if (k % 2) { b.cable(yellow, w.at(x, 2.02, 0.14), w.at(x + 0.35, 2.02, 0.14), 0.017, 0.5 + k * 0.1); w.box(steel, x + 0.1, 1.62, 0.05, 0.16, 0.03, 0.11); } else chain(b, s, w.at(x, 1.99, 0.135), w.at(x + 0.3, 1.99, 0.135), 0.42 + k * 0.09); }
    // Pipes through the holes of the frames: fire main, ballast, and a heating line wrapped against the frost.
    b.pipe(red, [w.at(14.05, 5.32, 0.2), w.at(39.95, 5.32, 0.2)], 0.07); lagged(b, s, [w.at(14.05, 5.72, 0.24), w.at(39.95, 5.72, 0.24)], 0.13, 1.9, dir > 0); b.pipe(s.grey, [w.at(14.05, 6.45, 0.2), w.at(39.95, 6.45, 0.2)], 0.05);
    for (let z = 16; z < 40; z += 4) { w.valve(z + 1.4, 5.32, 0.2, 0.12); w.rod(steel, [z + 2.6, 5.32, 0.2], [z + 2.68, 5.32, 0.2], 0.12, 16).rod(steel, [z + 2.7, 5.32, 0.2], [z + 2.78, 5.32, 0.2], 0.12, 16).box(steel, z + 0.4, 5.55, 0.04, 0.6, 0.3); }
    b.pipe(steel, [w.at(29.4, 5.25, 0.2), w.at(29.4, 4.5, 0.1), w.at(29.4, 1.35, 0.1)], 0.035); w.valve(29.4, 2.35, 0.09, 0.08, true).dial('bar', 29.4, 2.75, 0.075, 0.1);
    tray(b, s, w.at(14.1, 6.98, 0.8), w.at(39.9, 6.98, 0.8), [1, 0, 0], [0, 1, 0], 0.45, 8);
    // Junction boxes with cables that come down from the tray.
    for (const z of dir < 0 ? [20.4, 32.4] : [22.4, 28.4, 34.4]) { w.box(s.grey, z, 4.1, 0.34, 0.42, 0.12).bolts(steel, [z - 0.13, 4.27, 0.12], [z + 0.13, 4.27, 0.12], 2, 0.01).bolts(steel, [z - 0.13, 3.93, 0.12], [z + 0.13, 3.93, 0.12], 2, 0.01); for (const k of [-0.09, 0, 0.09]) w.pipe(s.rubber, [[z + k, 4.3, 0.06], [z + k, 6.4 - k, 0.07], [z + k, 6.95, 0.7]], 0.013, 0.08, 7).rod(s.brass, [z + k, 4.3, 0.06], [z + k, 4.35, 0.06], 0.02, 6); }
  }
  // A cargo net hangs on hooks on the side without freight; lashing bars and turnbuckles stand in their rack.
  const star = new Side(b, s, 'x', -8, 1), port = new Side(b, s, 'x', 8, -1), rope = s.lagging;
  { const y = (u: number, k: number) => 3.75 - k * 0.24 - Math.sin((u - 24.2) / 2.6 * Math.PI) * (0.2 + k * 0.035); for (let k = 0; k <= 8; k++) for (let u = 24.2; u < 26.75; u += 0.2) star.rod(rope, [u, y(u, k), 0.13 + 0.015 * Math.sin(u * 9 + k)], [u + 0.2, y(u + 0.2, k), 0.13 + 0.015 * Math.sin((u + 0.2) * 9 + k)], k ? 0.008 : 0.016, 6); for (let u = 24.2; u < 26.9; u += 0.2) for (let k = 0; k < 8; k++) star.rod(rope, [u, y(u, k), 0.135], [u + Math.sin(k * 3 + u) * 0.02, y(u, k + 1), 0.135], 0.008, 6); for (const u of [24.2, 25.5, 26.8]) star.rod(steel, [u, y(u, 0) + 0.05, 0], [u, y(u, 0) + 0.05, 0.15], 0.014, 8); }
  star.box(rib, 37.9, 1.4, 1.3, 0.05, 0.14).box(rib, 37.9, 2.5, 1.3, 0.05, 0.14); for (let k = 0; k < 9; k++) star.rod(k % 3 ? steel : yellow, [37.4 + k * 0.125, 1.1, 0.09], [37.4 + k * 0.125 + 0.03, 3 + (k % 2) * 0.35, 0.1], 0.014, 8).rod(steel, [37.4 + k * 0.125, 1.1, 0.09], [37.4 + k * 0.125, 1.45, 0.09], 0.024, 8);
  // Rungs in the corner, up to the deck, and the frame with the safety line beside them.
  for (let y = 1.4; y < 7.9; y += 0.3) port.rod(steel, [38.9, y, 0.12], [39.35, y, 0.12], 0.014, 8).rod(steel, [38.9, y, 0], [38.9, y, 0.12], 0.014, 6).rod(steel, [39.35, y, 0], [39.35, y, 0.12], 0.014, 6);
  port.rod(yellow, [39.6, 1.1, 0.1], [39.6, 7.9, 0.1], 0.018, 8);
  // Deck beams; longitudinal girders carry the edge of the hatch.
  for (let z = 15; z < 40; z += 2) for (const [x0, x1] of z > 21.5 && z < 32.5 ? [[-7.9, -4.3], [4.3, 7.9]] as const : [[-7.9, 7.9]] as const) { b.block(rib, [x0, 7.45, z - 0.012], [x1, 8, z + 0.012]).block(rib, [x0, 7.43, z - 0.1], [x1, 7.455, z + 0.1]); }
  for (const x of [-4.2, 4.2]) { b.cut(rib, [[14, 7.2], [40, 7.2], [40, 8], [14, 8]], 0.03, [x + 0.015, 0, 0], [0, 0, 1], [0, 1, 0], Array.from({ length: 12 }, (_, k) => [16 + k * 2, 7.6, 0.24, 0.16])); b.block(rib, [x - 0.18, 7.16, 14], [x + 0.18, 7.2, 40]); }
  for (const z of [21.8, 32.2]) b.block(rib, [-4.2, 7.2, z - 0.015], [4.2, 8, z + 0.015]).block(rib, [-4.2, 7.16, z - 0.18], [4.2, 7.2, z + 0.18]);
  for (const x of [-6.6, -5.4, -2.8, -1.4, 0, 1.4, 2.8, 5.4, 6.6]) for (const [z0, z1] of Math.abs(x) < 4 ? [[14, 21.7], [32.3, 40]] as const : [[14, 40]] as const) b.block(rib, [x - 0.01, 7.8, z0], [x + 0.01, 8, z1]).block(rib, [x - 0.035, 7.78, z0], [x + 0.035, 7.8, z1]);
  // Ice where water came in: icicles along the edge of the hatch and a frozen spill down one side.
  for (let k = 0; k < 90; k++) { const r = Math.abs(Math.sin(k * 91.7)), q = Math.abs(Math.sin(k * 37.3)), l = 0.12 + r ** 3 * 0.95, side = k % 4, at: V3 = side < 2 ? [side ? 4.12 : -4.12, 7.18, 22 + q * 10] : [-4 + q * 8, 7.18, side > 2 ? 21.9 : 32.1]; b.put(ice, new ConeGeometry(0.02 + l * 0.045, l, 7).rotateX(Math.PI), new Matrix4().makeTranslation(at[0], at[1] - l / 2, at[2])); }
  // Fixing points for cargo and drains, let into the floor.
  for (const x of [-6.6, -4.2, -1.6, 1.6, 4.4, 6.8]) for (let z = 15.4; z < 40; z += 3) if (!(x < 0.5 && x > -2.5 && z > 35)) { b.rod(dark, [x, 0.99, z], [x, 1.008, z], 0.12, 20); b.put(steel, new TorusGeometry(0.12, 0.012, 8, 24).rotateX(Math.PI / 2), new Matrix4().makeTranslation(x, 1.006, z)); b.box(steel, [0.2, 0.024, 0.03], [x, 1.014, z], z); }
  for (const [x, z] of [[-6.2, 21], [-6.2, 33], [6.3, 26], [1.2, 18.4], [5.6, 37]] as const) { b.box(s.black, [0.5, 0.008, 0.5], [x, 1.004, z]); for (let k = -4; k <= 4; k++) b.box(steel, [0.022, 0.018, 0.5], [x + k * 0.055, 1.012, z]); for (const e of [-1, 1]) b.box(steel, [0.56, 0.022, 0.035], [x, 1.012, z + e * 0.26]).box(steel, [0.035, 0.022, 0.52], [x + e * 0.265, 1.012, z]); }
  // The two ends: stiffeners with brackets, lettering, drain pipes, a manhole.
  const fore = new Side(b, s, 'z', 14, 1), aft = new Side(b, s, 'z', 40, -1);
  fore.sign('hold-fwd', 0, 5.2, 0.7).sign('swl', 4.6, 5.2, 0.42); aft.sign('hold', -4.6, 5.4, 0.8).sign('smoke', 2.9, 3.3, 0.42).sign('fr-40', 4.9, 5.4, 0.4).sign('clear', 0, 5.15, 0.36);
  for (const [w, free] of [[fore, 0], [aft, 1]] as const) for (let u = -7.2; u < 7.5; u += 0.8) { const door = free && Math.abs(u) < 2, y0 = door ? 4.9 : 1; w.box(rib, u, (y0 + 8) / 2, 0.014, 8 - y0, 0.11).box(rib, u, (y0 + 8) / 2, 0.08, 8 - y0, 0.014, 0.11); if (!door) b.cut(rib, [[0, 1], [0.14, 1], [0, 1.4]], 0.014, w.at(u + 0.05, 0, 0), w === fore ? [0, 0, 1] : [0, 0, -1], [0, 1, 0]); b.cut(rib, [[0.1, 8], [0.7, 8], [0.1, 7.2]], 0.014, w.at(u, 0, 0), w === fore ? [0, 0, 1] : [0, 0, -1], [0, 1, 0]); }
  for (const w of [fore, aft]) { w.box(rib, 0, 6.2, 15.8, 0.03, 0.15).box(rib, 0, 6.2, 15.8, 0.16, 0.02, 0.14); w.pipe(steel, [[-6, 1.1, 0.09], [-6, 7.9, 0.09]], 0.055); lagged(b, s, [w.at(5.6, 1.1, 0.1), w.at(5.6, 7.9, 0.1)], 0.07, 1.4, true); for (const y of [2.2, 4.6]) w.box(steel, -6, y, 0.2, 0.05, 0.13); }
  fore.box(rib, -1.6, 2.6, 1.5, 1.9, 0.12).frame(steel, -1.6, 2.6, 1.2, 1.6, 0.1, 0.03, 0.12).ring(steel, -1.6, 2.6, 0.15, 0.16, 0.016); for (const y of [1.75, 3.45]) fore.bolts(steel, [-2.25, y, 0.12], [-0.95, y, 0.12], 9, 0.028); for (const u of [-2.25, -0.95]) fore.bolts(steel, [u, 1.95, 0.12], [u, 3.25, 0.12], 7, 0.028);
  // Upright angles that guide a container into its place against the wall.
  for (const u of [-4.8, 3.6]) aft.box(yellow, u, 4.2, 0.03, 6.2, 0.15).box(yellow, u + 0.08, 4.2, 0.16, 6.2, 0.02);
  // The heavy frame of the watertight door with its dogs.
  aft.box(rib, -1.68, 2.75, 0.34, 3.8, 0.1).box(rib, 1.68, 2.75, 0.34, 3.8, 0.1).box(rib, 0, 4.58, 3.7, 0.34, 0.1).frame(steel, 0, 2.72, 3.12, 3.52, 0.05, 0.03, 0.1);
  for (const e of [-1, 1]) for (const y of [1.5, 2.3, 3.1, 3.9]) aft.rod(steel, [e * 1.68, y, 0.1], [e * 1.68, y, 0.13], 0.05, 14).box(steel, e * 1.6, y, 0.26, 0.05, 0.02, 0.125).box(s.brass, e * 1.5, y, 0.08, 0.07, 0.02, 0.12); for (const u of [-0.9, 0, 0.9]) aft.rod(steel, [u, 4.6, 0.1], [u, 4.6, 0.13], 0.05, 14).box(steel, u, 4.5, 0.05, 0.24, 0.02, 0.125);
  aft.box(red, -4.1, 2.5, 0.62, 0.62, 0.12).sign('fire', -4.1, 2.52, 0.22, 0.125).frame(s.dark, -4.1, 2.5, 0.56, 0.56, 0.015, 0.006, 0.12); prop('extinguisher', aft.at(-3.45, 1.55, 0.1), Math.PI, 0.9); aft.box(steel, -3.45, 1.53, 0.36, 0.03, 0.2).box(steel, -3.45, 1.7, 0.36, 0.3, 0.012); prop('fire-alarm', aft.at(2.15, 2.35, 0), Math.PI, 1.3);
  aft.box(s.grey, 2.9, 2.35, 0.42, 0.6, 0.12).box(yellow, 2.9, 2.2, 0.1, 0.1, 0.03, 0.12).sign('lights', 2.9, 2.5, 0.045, 0.125, true).gland(2.8, 2.7, 0.02, -2.4, 0.06).gland(3, 2.7, 0.02, -2.4, 0.06);
  // A chain hoist that somebody left halfway down.
  { const x = -5.4, z = 19.2; b.girder(yellow, [x, 7.55, 15], [x, 7.55, 24], 0.24); b.box(yellow, [0.3, 0.34, 0.42], [x, 7.12, z]).rod(dark, [x - 0.2, 7.12, z], [x + 0.2, 7.12, z], 0.15, 18); for (const e of [-1, 1]) for (const f of [-1, 1]) b.rod(steel, [x + e * 0.1, 7.46, z + f * 0.12], [x + e * 0.03, 7.46, z + f * 0.12], 0.06, 14); chain(b, s, [x - 0.05, 6.95, z], [x - 0.05, 5.35, z], 0, 0.045); chain(b, s, [x + 0.12, 7, z + 0.1], [x + 0.2, 7, z + 0.1], 2.1, 0.03); hook(b, s, [x - 0.05, 5.35, z]); }
  // The passage: ribs, a door frame at each end, pipes and a cable ladder at the ceiling, a grab rail, lettering.
  for (const e of [-1, 1] as const) { const w = new Side(b, s, 'x', e * 1.5, e > 0 ? -1 : 1);
    for (const z of [41.75, 42.6, 43.4]) w.box(rib, z, 2.7, 0.014, 3.4, 0.08).box(rib, z, 2.7, 0.08, 3.4, 0.014, 0.08); w.box(rib, 43.93, 2.7, 0.14, 3.4, 0.12).box(steel, 40.2, 2.7, 0.3, 3.4, 0.05); for (const y of [1.6, 2.4, 3.2, 4]) w.rod(steel, [43.93, y, 0.12], [43.93, y, 0.15], 0.04, 12).box(steel, 43.9, y, 0.18, 0.04, 0.018, 0.13);
    w.rod(yellow, [41.6, 1.95, 0.1], [43.7, 1.95, 0.1], 0.02, 10); for (const z of [41.7, 42.6, 43.6]) w.rod(steel, [z, 1.95, 0], [z, 1.95, 0.1], 0.012, 6);
    for (const [y, r, m] of [[4.2, 0.055, red], [4.05, 0.035, s.copper], [3.95, 0.03, steel], [3.84, 0.03, s.grey]] as const) { w.rod(m, [41.25, y, 0.08], [44, y, 0.08], r, 12); for (const z of [41.9, 43.1]) w.box(steel, z, y, 0.03, r * 2 + 0.03, 0.12); }
    if (e < 0) { w.valve(42.2, 4.2, 0.08, 0.075).box(s.grey, 43, 3.1, 0.4, 0.5, 0.11).sign('lights', 43, 3.2, 0.04, 0.115, true).sign('volts', 43, 3, 0.14, 0.115); for (const k of [-0.12, -0.04, 0.04, 0.12]) w.gland(43 + k, 3.35, 0.018, -0.7, 0.05); } else w.sign('fr-40', 42.6, 3.25, 0.26).sign('noise', 43, 2.6, 0.2).dial('bar', 42.1, 3.55, 0.07, 0.03).dial('temp', 42.3, 3.55, 0.07, 0.03); }
  for (const z of [41.75, 42.6, 43.4]) b.block(rib, [-1.5, 4.32, z - 0.007], [1.5, 4.4, z + 0.007]).block(rib, [-1.5, 4.3, z - 0.04], [1.5, 4.32, z + 0.04]); tray(b, s, [-0.55, 4.3, 41.25], [-0.55, 4.3, 44], [1, 0, 0], [0, 1, 0], 0.4, 6);
  // Lamps: bulkhead lamps along the sides, two small ones in the passage. The hatch gives the cold light.
  const lamp = (at: V3, out: V3, power: number, hers: number, on?: () => number) => caged(s, b, at, out, 0xffd6a6, power, hers, on), bad = () => (stage.game.powerOff ? 0 : Math.sin(performance.now() * 0.013) + Math.sin(performance.now() * 0.0071) > 1.7 ? 0.25 : 1);
  for (const [x, z] of [[-1, 18], [1, 20], [-1, 28], [1, 27], [-1, 34], [1, 36]] as const) lamp([x * 7.85, 4.75, z], [-x, 0, 0], 16, 3, z === 34 ? bad : undefined);
  lamp([0.45, 4.36, 41.9], [0, -1, 0], 7, 0); lamp([0.45, 4.36, 43.4], [0, -1, 0], 7, 0); for (const u of [-2.6, 2.4]) lamp([u, 4.6, 39.87], [0, 0, -1], 7, 0); stage.lamp([0.6, 4.1, 45.2], 0xffc88c, 2.2); stage.lamp([0.6, 4.6, 39], 0xffc88c, 2);
  room.lamp([-1.5, 9.4, 25], 0x8fb8d8, 26, () => 1); room.lamp([1.8, 9.4, 29.5], 0x8fb8d8, 26, () => 1); stage.lamp([0.5, 7.4, 27.5], 0x9cc4dc, 7, () => 1);
  emergency(s, b, aft, -0.9, 4.95, 0x58d890, 6); emergency(s, b, fore, 3, 4.4, 0xff6a40, 18);
  group.add(b.build(), needles(s, seen), drips(s, [[4.1, 7.1, 25.3], [-4.1, 7.1, 30.2], [-7.4, 5.2, 21.4], [2.2, 7.1, 32.1], [7.3, 5.2, 30.1]], 1, seen), ...hatchLight(stage)); return group;
}
/** Links between two points, hanging through by `sag`. */
export function chain(b: RoomBatch, s: Shared, from: V3, to: V3, sag: number, size = 0.03) {
  const at = (t: number): V3 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - sag * 4 * t * (1 - t), from[2] + (to[2] - from[2]) * t]; let long = 0; for (let k = 0; k < 20; k++) { const p = at(k / 20), q = at((k + 1) / 20); long += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
  const count = Math.max(2, Math.round(long / (size * 1.5))), up = new Matrix4(); for (let k = 0; k < count; k++) { const p = at((k + 0.5) / count), q = at(Math.min(1, (k + 0.6) / count)), d = Math.hypot(q[0] - p[0], q[2] - p[2]), lean = Math.atan2(d, Math.abs(q[1] - p[1])) * (q[1] > p[1] ? 1 : -1); up.makeRotationY(Math.atan2(q[0] - p[0], q[2] - p[2])).multiply(new Matrix4().makeRotationX(-lean)).multiply(new Matrix4().makeRotationY(k % 2 ? 0 : Math.PI / 2)); b.put(s.steel, new TorusGeometry(size * 0.55, size * 0.17, 5, 10).scale(0.72, 1.35, 1), up.setPosition(...p)); }
}
/** A crane hook in its block. */
export function hook(b: RoomBatch, s: Shared, [x, y, z]: V3) { b.box(s.yellow, [0.1, 0.16, 0.12], [x, y, z]).rod(s.steel, [x, y - 0.08, z], [x, y - 0.18, z], 0.022, 10).put(s.steel, new TorusGeometry(0.075, 0.021, 10, 20, 4.4).rotateZ(-2.9), new Matrix4().makeTranslation(x, y - 0.25, z)); }

/** Cold light and a few flakes that fall through the open hatch. */
function hatchLight(stage: Stage) {
  // The sun of the scene stands for the moon: its rays lean by 0.58 to +X and 0.86 to +Z for each metre down.
  const down = 7.6, dx = 0.58 * down, dz = 0.86 * down, points: number[] = [], across: number[] = [], top = 8.6;
  for (let n = 0; n < 5; n++) {
    const x0 = -3.6 + n * 1.8; points.push(x0, top, 22.4, x0, top, 31.6, x0 + dx, top - down, 31.6 + dz, x0, top, 22.4, x0 + dx, top - down, 31.6 + dz, x0 + dx, top - down, 22.4 + dz); across.push(0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(across), 2));
  const time = uniform(0), u = uv(), n = texture(stage.noise).sample(vec2(u.x.mul(0.9), u.y.mul(0.12).add(time.mul(0.004)))).r, light = new NodeMaterial();
  Object.assign(light, { transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false }); light.fragmentNode = vec4(uniform(new Color(0x86b4d0)).mul(smoothstep(0, 0.22, u.x).mul(ramp(1, 0.78, u.x)).mul(smoothstep(0, 0.5, u.y)).mul(smoothstep(2, 7, length(positionView)))).mul(smoothstep(0.3, 0.7, n)).mul(0.05), 1);
  const beam = new Mesh(g, light);
  const count = 170, at = new Float32Array(count * 3), flakes = new InstancedBufferGeometry(), square = new PlaneGeometry(1, 1), places = new InstancedBufferAttribute(at, 3); let seed = 5; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < count; n++) at.set([(random() - 0.5) * 7.6, 1 + random() * 8, 22.3 + random() * 9.4], n * 3);
  places.setUsage(DynamicDrawUsage); flakes.index = square.index; flakes.setAttribute('position', square.attributes.position!); flakes.setAttribute('uv', square.attributes.uv!); flakes.setAttribute('at', places); flakes.instanceCount = count;
  // Small squares that face the camera, as large as points of 0.07.
  const look = new MeshBasicNodeMaterial({ color: 0xb9ccd8, map: glowTexture(), transparent: true, opacity: 0.8, depthWrite: false }); look.positionNode = attribute('at', 'vec3').add(cameraWorldMatrix.mul(vec4(positionGeometry.xy.mul(0.07).div(cameraProjectionMatrix.element(1).y), 0, 0)).xyz) as N;
  const snow = new Mesh(flakes, look); snow.frustumCulled = false;
  stage.each(({ time: now, seconds }) => {
    if (!snow.parent?.visible) return; // the room is out of sight
    time.value = now;
    for (let n = 0; n < count; n++) { at[n * 3 + 1]! -= seconds * (0.5 + (n % 7) * 0.07); at[n * 3]! += Math.sin(now * 0.8 + n) * seconds * 0.14; if (at[n * 3 + 1]! < 1) at[n * 3 + 1] = 9; }
    places.needsUpdate = true;
  });
  return [beam, snow];
}
