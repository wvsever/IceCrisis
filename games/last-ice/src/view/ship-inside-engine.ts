import { CylinderGeometry, Matrix4, Mesh, TorusGeometry, type BufferGeometry, type Group } from 'three';
import type { V3 } from '../sim/solid';
import { glsl, inRoom, lagged, RoomBatch, Side, split, tray, tubes, type Shared } from './ship-inside-kit';
import type { Stage } from './stage';

/** The engine room: two main engines let into the walls, pipes, switchboards. Warm and oily. */
export function engine(stage: Stage, s: Shared, walls: BufferGeometry): Group {
  const photo = inRoom(stage, [0.17, 0.13, 0.085]);
  const near = `if (W.y < 5.59 && W.z < 61.52) ${glsl.corners([-8, 1, 44], [8, 8, 61.5], 1.8, 0.45)} else ${glsl.corners([-8, 5.6, 58], [8, 11, 68], 1.6, 0.5)}`;
  const parts = split(walls, (n, p) => n.y > 0.5 ? (p.y > 5 ? 'catwalk' : 'floor') : n.y < -0.5 ? 'roof' : 'sides');
  const oil = 'albedo *= 0.62 + grain * 0.6; { float low = smoothstep(2.4, 0.9, W.y + (texture2D(pNoise, vec2(W.x + W.z, W.y * 0.5) * 0.3).r - 0.5) * 1.6) * step(aN.y, 0.6); albedo *= mix(vec3(1.0), vec3(0.62, 0.52, 0.42), low); rough = mix(rough, 0.32, low * 0.7); }';
  // The engines keep the light off the wall around them.
  const shade = '{ vec2 q = abs(vec2(W.z - 48.2, W.y - 3.9)) - vec2(3.6, 3.0); float d = max(q.x, q.y); if (aN.x > 0.5) albedo *= 0.35 + 0.65 * smoothstep(-0.3, 0.9, d); }';
  const cream = photo('paint', { size: 2.2, tint: 0xb9b5a1, paint: 1, metal: 0.3, extra: `if (W.y < 2.5 || (W.y > 5.55 && W.y < 6.6)) albedo *= vec3(0.36, 0.47, 0.42);${glsl.seams(2.4, 1.75)}${glsl.runs(0.55, 'vec3(0.11, 0.05, 0.022)')}${oil}${glsl.stripes('smoothstep(5.38, 5.4, W.y) * step(W.y, 5.601) * step(0.5, aN.z) * step(abs(W.z - 61.5), 0.02)')}${shade}${near}` });
  const slick = '{ float a = texture2D(pNoise, W.xz * 0.05 + 0.3).r, b = texture2D(pNoise, W.xz * 0.23).r; float k = smoothstep(0.42, 0.75, a * 0.65 + b * 0.35); albedo *= mix(vec3(1.0), vec3(0.42, 0.35, 0.28), k); rough = mix(rough, 0.2, k * 0.8); albedo *= 0.75 + b * 0.5; }';
  // Stripes warn of the belt, the pistons and the edge.
  const belt = 'smoothstep(51.55, 51.57, W.z) * step(W.z, 52.0) + step(56.0, W.z) * smoothstep(56.45, 56.43, W.z)';
  const press = '{ vec2 q = abs(vec2(abs(W.x) - 4.5, W.z - 59.15)) - vec2(1.5, 1.65); float d = max(q.x, q.y); ';
  const materials: Record<string, typeof cream> = {
    sides: cream, roof: photo('paint', { size: 2.2, tint: 0x979078, paint: 1, metal: 0.3, extra: `${glsl.runs(0.4, 'vec3(0.05, 0.035, 0.02)')}albedo *= 0.75;` }),
    floor: photo('tread', { size: 1.1, tint: 0xa8a294, paint: 0.45, extra: `${slick}${glsl.stripes(belt)}${press}${glsl.stripes('step(0.0, d) * step(d, 0.34)')} }${glsl.seams(2, 2)}${near}` }),
    catwalk: photo('grate', { size: 1.3, tint: 0x9f9b90, paint: 0.4, extra: `${slick}${glsl.stripes('smoothstep(61.86, 61.84, W.z)')}${near}` }),
  };
  for (const [name, g] of Object.entries(parts)) stage.add(new Mesh(g, materials[name]!));

  const b = new RoomBatch(), left = new Side(b, s, 'x', 8, -1), right = new Side(b, s, 'x', -8, 1), fore = new Side(b, s, 'z', 44, 1), front = new Side(b, s, 'z', 61.5, -1), aft = new Side(b, s, 'z', 68, -1);
  const rib = photo('paint', { size: 2.2, tint: 0xaaa695, paint: 1, metal: 0.3, extra: `${oil}albedo *= 0.8;` }), panel = photo('panel', { size: 1.6, tint: 0x9ba59e, paint: 1, metal: 0.4, extra: 'albedo *= 0.7 + grain * 0.5;' }), duct = photo('panel', { size: 1.1, tint: 0x9a9c98, paint: 1, metal: 1.4, rough: 0.8, extra: 'albedo *= 0.6 + grain * 0.7;' });
  const glow = [mainEngine(stage, b, s, left, 1), mainEngine(stage, b, s, right, 2)];
  pressRim(b, s, [-6, 57.5, -3, 60.8]); pressRim(b, s, [3, 57.5, 6, 60.8]);

  // Beams under the ceiling, a fresh air duct, exhausts, cable trays.
  for (let z = 45; z < 60.4; z += 2.2) { b.block(rib, [-8, 7.68, z - 0.02], [8, 8, z + 0.02]).block(rib, [-8, 7.66, z - 0.12], [8, 7.69, z + 0.12]); }
  for (const x of [-2.4, 2.4]) b.block(rib, [x - 0.02, 7.6, 44], [x + 0.02, 8, 60.4]).block(rib, [x - 0.13, 7.57, 44], [x + 0.13, 7.61, 60.4]);
  b.block(duct, [3.2, 6.95, 44], [4.3, 7.5, 60.2]); for (let z = 45.1; z < 60.2; z += 1.5) b.block(s.steel, [3.16, 6.91, z - 0.02], [4.34, 7.54, z + 0.02]);
  for (const z of [46.6, 52.4, 58]) b.block(s.dark, [3.4, 6.9, z - 0.3], [4.1, 6.96, z + 0.3]); for (const z of [46.6, 52.4, 58]) for (let n = 0; n < 6; n++) b.box(duct, [0.7, 0.02, 0.05], [3.75, 6.885, z - 0.25 + n * 0.1]);
  lagged(b, s, [[-3.7, 7.15, 44], [-3.7, 7.15, 59.6], [-3.7, 7.95, 59.6]], 0.27, 1.2); lagged(b, s, [[-4.45, 7.3, 44], [-4.45, 7.3, 58.8], [-7.7, 7.3, 58.8], [-7.7, 5.9, 58.8], [-8, 5.9, 58.8]], 0.14, 1.4);
  for (const [x, y, r, m] of [[-3, 7.42, 0.06, s.red], [-2.85, 7.3, 0.04, s.steel], [2.75, 7.4, 0.07, s.steel], [2.9, 7.25, 0.045, s.yellow], [4.8, 7.35, 0.09, s.grey], [5.02, 7.4, 0.05, s.steel]] as const) { b.rod(m, [x, y, 44], [x, y, 60.4], r, 8); for (let z = 47.4; z < 60; z += 4.3) b.rod(s.steel, [x, y, z], [x, y, z + 0.09], r * 1.7, 10); }
  for (let z = 45.4; z < 60; z += 2.2) for (const x of [-3.7, 3.75, -4.45, 4.9]) b.rod(s.steel, [x, 7.2, z], [x, 7.7, z], 0.012, 5);
  tray(b, s, [0.9, 7.3, 44], [0.9, 7.3, 60.4], [1, 0, 0], [0, 1, 0], 0.55, 9); tray(b, s, [-1.2, 7.45, 44], [-1.2, 7.45, 60.4], [1, 0, 0], [0, 1, 0], 0.35, 6);

  // Fore wall: the door from the hold, its lettering, cabinets.
  fore.box(rib, -1.7, 2.75, 0.32, 3.8, 0.1).box(rib, 1.7, 2.75, 0.32, 3.8, 0.1).box(rib, 0, 4.58, 3.72, 0.32, 0.1).sign('engine-room', 0, 5.1, 0.42).sign('noise', -2.3, 3.2, 0.3).sign('hot', 2.35, 3.2, 0.26);
  fore.cabinet(panel, -4.2, 1.15, 2.4, 2, 3).sign('volts', -4.2, 2.8, 0.24, 0.13).sign('switches', -5, 2.65, 0.42, 0.13); fore.cabinet(s.grey, 3.9, 1.3, 0.7, 1.5); fore.box(s.red, 5.2, 2.2, 0.7, 0.7, 0.13).sign('fire', 5.2, 2.2, 0.26, 0.134);
  for (const u of [-6.6, 6.6]) fore.box(rib, u, 4.4, 0.16, 6.8, 0.1).box(rib, u, 4.4, 0.32, 6.8, 0.025, 0.1);
  for (const y of [5.7, 5.95, 6.15]) fore.rod(y > 6 ? s.steel : s.red, [-7.9, y, 0.12], [7.9, y, 0.12], y > 6 ? 0.03 : 0.055, 8);

  // Behind the belt: a guard and the drive. Behind the pistons: a switchboard on one side, a manifold with valves on the other.
  for (const w of [left, right]) { w.box(s.yellow, 54, 1.35, 4, 0.14, 0.09).box(s.yellow, 54, 1.75, 4, 0.05, 0.09); for (let z = 52.1; z < 56; z += 0.76) w.box(s.dark, z, 1.4, 0.07, 0.8, 0.07); w.sign('clear', 54, 2.35, 0.34); w.box(rib, 52.05, 4.4, 0.18, 6.8, 0.12).box(rib, 55.95, 4.4, 0.18, 6.8, 0.12); }
  right.box(s.dark, 58.7, 1.08, 4.9, 0.16, 0.14);
  for (let n = 0; n < 6; n++) { const u = 56.7 + n * 0.8; right.cabinet(panel, u, 1.16, 0.79, 2.7); right.sign('switches', u, 3.2, 0.6, 0.126).sign('lights', u, 3.62, 0.055, 0.126, true); for (let k = 0; k < 6; k++) right.box(s.dark, u, 1.5 + k * 0.05, 0.5, 0.02, 0.008, 0.122); }
  right.sign('volts', 58.7, 2.35, 0.24, 0.126); tray(b, s, right.at(56.6, 4.05, 0.02), right.at(61.4, 4.05, 0.02), [0, 1, 0], [1, 0, 0], 0.3, 6);
  for (let n = 0; n < 7; n++) { const u = 56.7 + n * 0.7, m = [s.steel, s.red, s.steel, s.grey, s.steel, s.yellow, s.steel][n]!; left.rod(m, [u, 1, 0.08], [u, 4.6, 0.08], 0.05, 10).valve(u, n % 2 ? 2.15 : 2.65, 0.06, 0.12, true, n % 3 ? s.red : s.steel); left.rod(s.steel, [u, 3.2, 0.08], [u, 3.27, 0.08], 0.085, 12); left.dial(n % 2 ? 'bar' : 'temp', u, 3.62, 0.1, 0.09); }
  left.rod(s.steel, [56.2, 1.35, 0.07], [61.4, 1.35, 0.07], 0.075, 10).rod(s.grey, [56.2, 4.2, 0.08], [61.4, 4.2, 0.08], 0.07, 10).sign('steam', 58.8, 3.05, 0.22, 0.02);
  // The face below the catwalk: tanks with manholes and sight glasses. Its top edge carries the stripes.
  front.box(rib, 0, 5.25, 15.8, 0.1, 0.1); for (let u = -7.2; u < 8; u += 2.4) front.box(rib, u, 3.1, 0.03, 4.2, 0.07).box(rib, u, 3.1, 0.14, 4.2, 0.02, 0.07);
  for (const u of [-6, 6]) { front.rod(s.grey, [u, 2.6, 0], [u, 2.6, 0.05], 0.46, 24).rod(s.steel, [u, 2.6, 0.05], [u, 2.6, 0.07], 0.36, 24); for (let n = 0; n < 14; n++) { const a = n * 0.4488; const at: V3 = [u + Math.cos(a) * 0.41, 2.6 + Math.sin(a) * 0.41, 0.05]; front.bolts(s.steel, at, at, 1, 0.024); } }
  front.sign('tank', -4, 4.75, 0.2).sign('tank-2', 4, 4.75, 0.2).sign('fr-64', -1.2, 4.75, 0.24);
  for (const u of [-1.5, 1.5]) { front.rod(s.steel, [u, 1.6, 0.08], [u, 4.2, 0.08], 0.03, 8).valve(u, 1.75, 0.05, 0.09, true).valve(u, 4, 0.05, 0.09, true); front.box(s.dark, u + 0.16, 2.9, 0.09, 1.9, 0.03).box(s.yellow, u + 0.16, 2.35, 0.04, 0.8, 0.012, 0.03); }
  front.rod(s.steel, [-7.9, 1.25, 0.08], [7.9, 1.25, 0.08], 0.06, 10).rod(s.red, [-7.9, 1.42, 0.06], [7.9, 1.42, 0.06], 0.035, 8);
  // Along the walls of the catwalk.
  for (const w of [left, right]) { for (const [y, r, m] of [[7.55, 0.07, s.steel], [7.35, 0.05, s.red], [7.2, 0.035, s.steel]] as const) w.rod(m, [61.6, y, 0.08], [68, y, 0.08], r, 8); w.box(rib, 61.7, 6.8, 0.16, 2.4, 0.11).box(rib, 64.8, 6.8, 0.12, 2.4, 0.09).box(rib, 67.8, 6.8, 0.16, 2.4, 0.11); }
  left.cabinet(panel, 63.3, 5.65, 1.3, 1.4, 2).sign('switches', 63, 6.6, 0.32, 0.126).sign('exit', 65.6, 6.7, 0.28).sign('fr-64', 66.8, 6.7, 0.3); right.sign('volts', 63.4, 6.6, 0.26);
  aft.sign('deck-2', -2.4, 7.1, 0.5);
  // Fittings with two tubes; warm light.
  for (const [x, z, power] of [[-0.2, 46.5, 13], [-0.2, 53, 13], [-0.2, 59, 11]] as const) { tubes(stage, b, s, [x, 7.2, z], 'x', 0xffc489, power * 1.5, 1.5); for (const k of [-0.6, 0.6]) b.rod(s.steel, [x + k, 7.2, z], [x + k, 7.95, z], 0.012, 5); }
  const room = b.build(); room.add(...glow.map((g) => { g.position.x += -room.position.x; g.position.z += -room.position.z; return g; })); return room;
}

/** The flank of a six-cylinder diesel: crankcase and camshaft flush with the wall, heads, exhaust and turbocharger hanging out above. */
function mainEngine(stage: Stage, b: RoomBatch, s: Shared, w: Side, no: 1 | 2) {
  const photo = inRoom(stage, [0.17, 0.13, 0.085]), paint = photo('paint', { size: 1.4, tint: 0x82998c, paint: 1, round: true, metal: 0.3, extra: '{ float k = smoothstep(0.5, 0.7, texture2D(pNoise, vec2(W.z * 0.7, W.y * 0.09)).r * 0.6 + grain * 0.4); albedo *= mix(vec3(0.95), vec3(0.28, 0.2, 0.13), k * 0.8); rough = mix(rough, 0.3, k * 0.6); albedo *= 0.7 + 0.3 * smoothstep(0.9, 2.4, W.y); if (W.y < 4.5) { albedo *= 0.45 + 0.55 * smoothstep(4.5, 3.6, W.y); if (abs(W.x) > 7.93) albedo *= 0.5; } }' });
  const u0 = 44.75, pitch = 1.02, u1 = u0 + 6 * pitch, mid = (u0 + u1) / 2, long = u1 - u0;
  w.box(s.dark, mid, 1.2, long + 0.2, 0.4, 0.15).box(paint, mid, 2.95, long, 3.2, 0.06).box(paint, mid, 1.5, long, 0.12, 0.14).box(paint, mid, 2.74, long, 0.1, 0.13).box(paint, mid, 3.72, long, 0.08, 0.13).box(paint, mid, 4.62, long + 0.1, 0.22, 1).box(paint, mid, 4.8, long, 0.16, 0.8);
  for (let n = 0; n < 6; n++) {
    const u = u0 + pitch * (n + 0.5);
    // Crankcase door with its nuts, camshaft cover, fuel pump.
    w.box(paint, u, 2.12, 0.8, 1, 0.06, 0.05).rod(paint, [u, 2.12, 0.1], [u, 2.12, 0.145], 0.3, 20).rod(s.steel, [u, 2.12, 0.14], [u, 2.12, 0.16], 0.07, 10); for (const y of [1.68, 2.56]) w.bolts(s.steel, [u - 0.34, y, 0.11], [u + 0.34, y, 0.11], 5, 0.026); for (const k of [-0.35, 0.35]) w.bolts(s.steel, [u + k, 1.88, 0.11], [u + k, 2.36, 0.11], 3, 0.026);
    w.box(paint, u, 3.22, 0.88, 0.74, 0.07, 0.05); for (const y of [2.92, 3.52]) w.bolts(s.steel, [u - 0.38, y, 0.12], [u + 0.38, y, 0.12], 4, 0.022); w.box(s.steel, u, 3.22, 0.2, 0.03, 0.03, 0.12);
    w.rod(s.steel, [u - 0.2, 3.8, 0.09], [u - 0.2, 4.35, 0.09], 0.065, 10).rod(paint, [u - 0.2, 3.95, 0.08], [u - 0.2, 4.15, 0.08], 0.08, 10); b.cable(s.steel, w.at(u - 0.2, 4.35, 0.1), w.at(u - 0.2, 5.15, 0.95), 0.016, -0.12, 6);
    w.box(paint, u - 0.49, 4.32, 0.05, 0.4, 0.12); w.dial('temp', u + 0.22, 4.12, 0.08, 0.06);
    // Head with rocker cover, nuts, and the exhaust elbow.
    w.box(paint, u, 5.15, 0.78, 0.55, 0.78, 0.08).box(s.steel, u, 5.43, 0.8, 0.035, 0.8, 0.07).rod(paint, [u, 5.52, 0.12], [u, 5.52, 0.84], 0.27, 16).box(paint, u, 5.5, 0.54, 0.16, 0.72, 0.12);
    for (const k of [-0.34, 0.34]) for (const o of [0.2, 0.7]) b.rod(s.steel, w.at(u + k, 5.44, o), w.at(u + k, 5.56, o), 0.045, 6); w.rod(s.dark, [u, 5.52, 0.84], [u, 5.52, 0.87], 0.06, 8); w.box(s.steel, u + 0.18, 5.1, 0.12, 0.2, 0.04, 0.86);
    b.pipe(s.lagging, [w.at(u, 5.6, 0.3), w.at(u, 6.05, 0.3), w.at(u, 6.35, 0.52)], 0.1, 0.2, 10);
  }
  w.rod(s.steel, [u0, 4.42, 0.12], [u1, 4.42, 0.12], 0.035, 8).rod(s.steel, [u0, 5, 0.94], [u1, 5, 0.94], 0.028, 8).rod(s.red, [u0, 4.9, 0.97], [u1, 4.9, 0.97], 0.02, 8);
  lagged(b, s, [w.at(u0 - 0.1, 6.55, 0.55), w.at(u1 - 0.1, 6.55, 0.55)], 0.29, pitch);
  w.sign(no === 1 ? 'me-1' : 'me-2', mid, 4.62, 0.17, 1.004);
  // Turbocharger at the end, with the air filter and the way up for the exhaust.
  const t = 51.35, spin = (o: number) => new Matrix4().makeRotationY(0).setPosition(...w.at(t, 5.75, o)), cast = photo('plates', { size: 0.8, tint: 0x9a8f80, round: true, metal: 0.5 });
  b.put(cast, new TorusGeometry(0.4, 0.2, 12, 28), spin(0.55)).put(s.steel, new CylinderGeometry(0.44, 0.44, 0.08, 28).rotateX(Math.PI / 2), new Matrix4().setPosition(...w.at(t - 0.2, 5.75, 0.55))).put(cast, new CylinderGeometry(0.3, 0.42, 0.5, 24).rotateX(Math.PI / 2), new Matrix4().setPosition(...w.at(t + 0.25, 5.75, 0.55)));
  for (let n = 0; n < 9; n++) b.put(n % 2 ? s.dark : s.grey, new CylinderGeometry(n % 2 ? 0.44 : 0.5, n % 2 ? 0.44 : 0.5, 0.07, 24).rotateX(Math.PI / 2), new Matrix4().setPosition(...w.at(t + 0.52 + n * 0.07, 5.75, 0.55)));
  const glow = new Mesh(new TorusGeometry(0.42, 0.012, 6, 32), stage.hot); glow.position.set(...w.at(t - 0.26, 5.75, 0.55));
  b.box(s.dark, [0.8, 0.3, 0.7], w.at(t + 0.1, 5.1, 0.45)); w.box(paint, t + 0.1, 4.75, 1, 0.45, 0.85);
  lagged(b, s, [w.at(u1 - 0.1, 6.55, 0.55), w.at(t, 6.55, 0.55), w.at(t, 5.95, 0.55)], 0.2); lagged(b, s, [w.at(t + 0.1, 5.9, 0.5), w.at(t + 0.1, 7.98, 0.5)], 0.26, 0.6);
  return glow;
}

/** Where a press rises from the floor: a rim. */
const pressRim = (b: RoomBatch, m: Shared, [x0, z0, x1, z1]: [number, number, number, number]) => { const y = 1.012, o = 0.06, bar = (min: V3, max: V3) => b.block(m.steel, min, max); bar([x0 - o, 1, z0 - o], [x1 + o, y + 0.02, z0]); bar([x0 - o, 1, z1], [x1 + o, y + 0.02, z1 + o]); bar([x0 - o, 1, z0], [x0, y + 0.02, z1]); bar([x1, 1, z0], [x1 + o, y + 0.02, z1]); };
