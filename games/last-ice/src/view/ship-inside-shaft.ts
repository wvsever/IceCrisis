import { Mesh, type BufferGeometry, type Group } from 'three';
import { caged, glsl, inRoom, lagged, RoomBatch, Side, split, tray, type Shared } from './ship-inside-kit';
import type { Stage } from './stage';

/** The shaft from the catwalk up to the bridge. What she climbs has yellow noses and tread plate; everything else stays flat and grey. */
export function shaft(stage: Stage, s: Shared, walls: BufferGeometry): Group {
  const photo = inRoom(stage, [0.13, 0.115, 0.09]);
  const near = `if (W.y < 16.42) ${glsl.corners([-6.5, 7, 60.5], [6.5, 16.4, 68], 1.5, 0.5)}`;
  const ledge = (x: number, y: number, z: number) => x > 1.95 && y < 14.35 && (z > 66.35 || (x > 4.35 && y > 13.85 && z > 64.95)) && !(z > 67.99 || x > 6.01);
  const parts = split(walls, (n, p) => n.y > 0.5 ? 'treads' : ledge(p.x, p.y, p.z) ? 'ledges' : n.y < -0.5 ? 'roof' : 'sides');
  // One band of colour for each deck, so the height reads at a glance.
  const band = 'for (int n = 0; n < 3; n++) { float y0 = n == 0 ? 8.75 : n == 1 ? 11.75 : 14.45; float k = step(y0, W.y) * step(W.y, y0 + 0.16); albedo = mix(albedo, n == 0 ? vec3(0.28, 0.16, 0.04) : n == 1 ? vec3(0.06, 0.16, 0.2) : vec3(0.26, 0.06, 0.035), k * 0.75); }';
  const nose = 'float top = min(min(abs(W.y - 8.6) + step(8.61, W.y) * 9.0, abs(W.y - 11.6) + step(11.61, W.y) * 9.0), abs(W.y - 14.3));';
  const materials: Record<string, ReturnType<Stage['photo']>> = {
    sides: photo('paint', { size: 2.2, tint: 0xb9bcb0, paint: 1, metal: 0.3, extra: `${band}${glsl.seams(2.2, 2.7)}${glsl.runs(0.45)}albedo *= 0.7 + grain * 0.5;${near}` }),
    roof: photo('paint', { size: 2.2, tint: 0x6b6e68, paint: 1, metal: 0.3, extra: glsl.runs(0.4) }),
    ledges: photo('paint', { size: 1.8, tint: 0x8f9a98, paint: 1, metal: 0.4, extra: `${nose}${glsl.seams(1.6, 1.5)}${glsl.runs(0.3)}albedo *= 0.8 + grain * 0.3;${glsl.stripes('step(top, 0.17) * step(aN.y, 0.5)')}${near}` }),
    treads: photo('tread', { size: 0.9, tint: 0x9c9a8e, paint: 0.6, extra: `{ vec2 e = vec2(min(abs(W.x - 2.0), min(abs(W.x - 4.4), abs(W.x - 6.0))), W.y > 13.0 ? abs(W.z - 65.0) : abs(W.z - 66.4)); float k = step(min(e.x, e.y), 0.13) * smoothstep(0.75, 0.5, grain); albedo = mix(albedo, vec3(0.4, 0.26, 0.035), k * 0.85); metal *= 1.0 - k; }` }),
  };
  for (const [name, g] of Object.entries(parts)) stage.add(new Mesh(g, materials[name]!));

  const b = new RoomBatch(), port = new Side(b, s, 'x', 6.5, -1), star = new Side(b, s, 'x', -6.5, 1), fore = new Side(b, s, 'z', 60.5, 1), aft = new Side(b, s, 'z', 68, -1);
  const rib = photo('paint', { size: 2.2, tint: 0xa6a99f, paint: 1, metal: 0.3, extra: `${glsl.runs(0.8)}albedo *= 0.8;` }), duct = photo('panel', { size: 1.1, tint: 0x9a9c98, paint: 1, metal: 1.4, rough: 0.8, extra: 'albedo *= 0.6 + grain * 0.7;' });
  // Stiffeners at each deck, flat enough to stay a wall, and frames between them.
  for (const y of [10.9, 13.6, 16.25]) { star.box(rib, 64.25, y, 7.4, 0.22, 0.05); fore.box(rib, 0, y, 13, 0.22, 0.05); aft.box(rib, -2.4, y, 8, 0.22, 0.05); }
  for (const z of [61.6, 64.2, 66.8]) star.box(rib, z, 12.2, 0.03, 8.3, 0.09).box(rib, z, 12.2, 0.16, 8.3, 0.02, 0.09);
  for (const x of [-4.4, -2, 0.4, 2.8, 5.2]) fore.box(rib, x, 12.2, 0.03, 8.3, 0.09).box(rib, x, 12.2, 0.16, 8.3, 0.02, 0.09);
  // Uptakes and cables that come up from the engine room in the far corner.
  b.block(duct, [-6.48, 9.3, 60.52], [-5.45, 16.4, 61.35]); for (let y = 9.4; y < 16.4; y += 1.35) b.block(s.steel, [-6.49, y - 0.02, 60.5], [-5.41, y + 0.02, 61.39]);
  for (let n = 0; n < 7; n++) b.box(s.dark, [0.7, 0.03, 0.06], [-5.96, 9.29, 60.68 + n * 0.09]);
  lagged(b, s, [[-4.95, 9.3, 60.85], [-4.95, 16.4, 60.85]], 0.2, 1.35); lagged(b, s, [[-4.4, 9.3, 60.8], [-4.4, 16.4, 60.8]], 0.12, 1.35);
  for (const x of [-4.95, -4.4]) b.pipe(s.lagging, [[x, 9.35, 60.82], [x, 9.1, 60.82], [x, 9.1, 60.5]], x < -4.5 ? 0.2 : 0.12, 0.2, 12);
  tray(b, s, star.at(63, 8.05, 0.02), star.at(63, 16.4, 0.02), [0, 0, 1], [1, 0, 0], 0.5, 9); tray(b, s, aft.at(-3.6, 8.05, 0.02), aft.at(-3.6, 16.4, 0.02), [1, 0, 0], [0, 0, -1], 0.35, 6);
  for (const [x, r, m] of [[-2.9, 0.05, s.red], [-2.72, 0.035, s.steel], [-2.58, 0.035, s.steel], [-2.4, 0.055, s.grey]] as const) { aft.rod(m, [x, 8.02, 0.08], [x, 16.4, 0.08], r, 10); for (let y = 9; y < 16; y += 1.7) aft.box(s.steel, x, y, r * 2 + 0.05, 0.04, 0.13); }
  aft.valve(-2.9, 9.9, 0.07, 0.11, true).valve(-2.4, 12.6, 0.07, 0.11, true, s.steel); aft.dial('bar', -2.65, 13.2, 0.09, 0.05);
  // The crew's ladder in its cage, on the wall that she does not climb.
  b.ladder(s.yellow, [-6.5, 8.4, 65.4], 7.9, Math.PI / 2); star.box(s.dark, 65.4, 8.3, 0.7, 0.05, 0.14);
  // Lettering, a box or two, a lamp on each level.
  aft.sign('deck-3', -0.4, 9.7, 0.62).sign('deck-4', -0.4, 12.5, 0.62).sign('deck-5', -0.4, 15.2, 0.62).sign('bridge', 1.2, 15.86, 0.3); port.sign('exit', 63.2, 9.8, 0.34).sign('exit', 63.2, 12.8, 0.34);
  star.sign('deck-3', 64.55, 9.7, 0.4).sign('deck-4', 64.55, 12.5, 0.4).sign('deck-5', 64.55, 15.2, 0.4);
  aft.box(s.grey, -5.1, 9.9, 0.5, 0.7, 0.12).sign('lights', -5.1, 10.1, 0.045, 0.125, true).sign('volts', -5.1, 9.75, 0.16, 0.125); port.box(s.grey, 61.6, 12.3, 0.5, 0.7, 0.12).box(s.red, 61.6, 15, 0.4, 0.5, 0.12);
  for (const y of [9.95, 10.1]) port.rod(y > 10 ? s.steel : s.rubber, [60.5, y + 2.9, 0.05], [68, y + 2.9, 0.05], 0.025, 6);
  caged(stage, b, s, aft.at(-1.4, 10.75, 0.02), [0, 0, -1], 0xffcf98, 10); caged(stage, b, s, port.at(62.4, 11.6, 0.02), [-1, 0, 0], 0xffcf98, 10); caged(stage, b, s, aft.at(-1.4, 14.2, 0.02), [0, 0, -1], 0xffcf98, 10);
  caged(stage, b, s, aft.at(-0.9, 18.9, 0.02), [0, 0, -1], 0xffdcb4, 5);
  return b.build();
}
