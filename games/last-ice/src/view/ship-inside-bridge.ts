import { ExtrudeGeometry, Matrix4, Mesh, MeshStandardMaterial, Shape, TorusGeometry, Vector2, Vector3, type BufferGeometry, type Group } from 'three';
import type { V3 } from '../sim/solid';
import { glsl, inRoom, RoomBatch, Side, split, type Shared } from './ship-inside-kit';
import type { SignName } from './ship-inside-signs';
import type { Stage } from './stage';

const extrude = (outline: [number, number][], depth: number) => new ExtrudeGeometry(new Shape(outline.map((p) => new Vector2(...p))), { depth, bevelEnabled: false });

/** The bridge: clean, painted, with instruments under and above the windows. The floor stays free. */
export function bridge(stage: Stage, s: Shared, walls: BufferGeometry): Group {
  const photo = inRoom(stage, [0.17, 0.16, 0.14]);
  const near = glsl.corners([-6, 17, 49], [6, 20.4, 64.01], 1.1, 0.5).replace('step(0.5, aN) * 99.0', 'step(0.5, aN) * 99.0 + step(63.9, W.z) * vec3(0.0, 0.0, 99.0)');
  const parts = split(walls, (n) => n.y > 0.5 ? 'floor' : n.y < -0.5 ? 'roof' : 'sides');
  // Panels of 1.2 m with narrow strips between them; a rail of dark laminate at hip height, scuffed below.
  const panels = '{ float h = aN.x > aN.z ? W.z : W.x, e = abs(fract(h / 1.2) - 0.5) * 1.2, w = fwidth(h); float strip = smoothstep(0.57 - w, 0.575, e); albedo *= 1.0 - strip * 0.4; pLean *= 0.4; if (W.y < 18.02) { albedo *= vec3(0.33, 0.42, 0.46); float scuff = smoothstep(0.55, 0.7, texture2D(pNoise, vec2(h * 0.35, W.y * 2.4)).r) * smoothstep(17.8, 17.2, W.y); albedo = mix(albedo, vec3(0.02), scuff * 0.5); } if (W.y < 17.12) albedo *= 0.25; }';
  const materials: Record<string, ReturnType<Stage['photo']>> = {
    sides: photo('paint', { size: 2.4, tint: 0xd2d4cb, paint: 1, metal: 0, rough: 1.05, relief: 0.3, extra: `albedo = mix(albedo, vec3(0.62, 0.64, 0.58), 0.6);${panels}albedo *= 0.88 + grain * 0.2;${near}` }),
    roof: photo('paint', { size: 2.4, tint: 0xd0d2ca, paint: 1, metal: 0, rough: 1.2, relief: 0.2, extra: `albedo = mix(albedo, vec3(0.6, 0.62, 0.57), 0.7);{ vec2 e = abs(fract(W.xz / vec2(1.2, 0.6)) - 0.5) * vec2(1.2, 0.6); float w = fwidth(W.x) + fwidth(W.z); albedo *= 1.0 - 0.5 * max(smoothstep(0.585 - w, 0.592, e.x), smoothstep(0.285 - w, 0.292, e.y)); vec2 c = fract(W.xz / 0.06) - 0.5; albedo *= 1.0 - 0.35 * (1.0 - smoothstep(0.12, 0.2, length(c))) * (1.0 - smoothstep(0.004, 0.02, w)); }${near}` }),
    // Linoleum: speckled, polished along the way she takes, with welded joints.
    floor: photo('paint', { size: 3, tint: 0x33454a, paint: 1, metal: 0, relief: 0.15, extra: `{ float a = texture2D(pNoise, W.xz * 0.11).r, c = texture2D(pNoise, W.xz * 2.3).b; albedo = mix(albedo, vec3(0.075, 0.11, 0.115), 0.7); albedo *= 0.72 + c * 0.5 * step(0.0, W.y); float e = abs(fract(W.x / 2.0) - 0.5) * 2.0, w = fwidth(W.x); albedo *= 1.0 - 0.45 * smoothstep(0.985 - w, 0.992, e); rough = 0.34 + a * 0.35; float track = smoothstep(1.9, 0.6, abs(W.x)); albedo = mix(albedo, vec3(0.14, 0.17, 0.165), track * 0.35 * smoothstep(0.35, 0.65, a)); }${glsl.stripes('smoothstep(63.68, 63.7, W.z) * step(-2.0, W.x)')}${near}` }),
  };
  for (const [name, g] of Object.entries(parts)) stage.add(new Mesh(g, materials[name]!));

  const b = new RoomBatch(), front = new Side(b, s, 'z', 49, 1), port = new Side(b, s, 'x', 6, -1), star = new Side(b, s, 'x', -6, 1), back = new Side(b, s, 'z', 64, -1);
  const shell = photo('paint', { size: 1.4, tint: 0x75858a, paint: 1, metal: 0.2, relief: 0.4 }), desk = photo('paint', { size: 1, tint: 0x1d2224, paint: 1, metal: 0.1, relief: 0.3, rough: 1.2 }), pale = photo('paint', { size: 1.4, tint: 0xc4c9c1, paint: 1, metal: 0.1, relief: 0.4 }), wood = new MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.45 });
  // Two consoles under the windows, no deeper than the old ones: the wheel to port, radar and chart plotter to starboard.
  for (const x of [3.6, -4]) {
    // The outline lies in Z and Y and is pushed out along -X.
    b.put(shell, extrude([[0.02, 0], [0.86, 0], [0.86, 0.1], [0.98, 0.16], [1.08, 0.86], [1.08, 0.94], [0.36, 1.14], [0.02, 1.14]], 2.4), new Matrix4().makeBasis(new Vector3(0, 0, 1), new Vector3(0, 1, 0), new Vector3(-1, 0, 0)).setPosition(x + 1.2, 17, 49)); b.box(desk, [2.38, 0.09, 0.78], [x, 17.05, 49.45]);
    for (const e of [-1.2, -0.4, 0.4]) { b.box(s.dark, [0.74, 0.52, 0.02], [x + e + 0.4, 17.5, 50.035]); b.box(s.steel, [0.12, 0.02, 0.03], [x + e + 0.4, 17.7, 50.05]); }
    // The sloping top with what lies on it.
    const slope = Math.atan2(0.2, 0.72), top = (u: number, k: number, lift = 0): V3 => [x + u, 17.94 + (k / 0.72) * 0.2 + lift * Math.cos(slope), 50.08 - k + lift * Math.sin(slope)];
    const flat = (u: number, k: number, lift: number) => new Matrix4().makeRotationX(-Math.PI / 2 + slope).setPosition(...top(u, k, lift));
    b.put(desk, extrude([[-1.17, -0.33], [1.17, -0.33], [1.17, 0.33], [-1.17, 0.33]], 0.012), flat(0, 0.36, 0));
    const lay = (name: SignName, u: number, k: number, high: number, lit = false) => b.put(lit ? s.signs.lit : s.signs.print, s.signs.quad(name, high), flat(u, k, 0.017));
    if (x > 0) { lay('data', -0.85, 0.4, 0.34, true); lay('data', 0.86, 0.4, 0.34, true); lay('keys', -0.85, 0.12, 0.14); lay('keys', 0.86, 0.12, 0.14); lay('rudder', -0.4, 0.5, 0.18); lay('rpm', 0.4, 0.5, 0.18); lay('lights', 0, 0.62, 0.04, true); }
    else { lay('radar', -0.72, 0.38, 0.46, true); lay('plot', 0.1, 0.4, 0.38, true); lay('keys', 0.86, 0.45, 0.18); lay('keys', 0.1, 0.1, 0.12); lay('lights', 0.86, 0.22, 0.045, true); }
    if (x > 0) {
      // A small wheel, as ships of this age have, and the two throttles beside it.
      const c: V3 = [x, 18.2, 49.98]; b.rod(s.dark, [x, 17.98, 49.78], [x, 18.2, 49.9], 0.045, 10); const tilt = new Matrix4().makeRotationX(-0.35).setPosition(...c);
      b.put(s.rubber, new TorusGeometry(0.21, 0.019, 8, 28), tilt); for (const a of [0.5, 2.6, 4.71]) { const q = (r: number) => new Vector3(Math.cos(a) * r, Math.sin(a) * r, 0).applyMatrix4(tilt).toArray(); b.rod(s.steel, q(0), q(0.21), 0.012, 6); } b.rod(s.dark, [x, 18.2, 49.95], [x, 18.21, 50], 0.05, 12);
      for (const u of [0.42, 0.56]) { b.box(s.dark, [0.09, 0.05, 0.26], top(u, 0.24, 0.03)); b.rod(s.steel, top(u, 0.22 + (u - 0.42) * 0.5, 0.04), top(u, 0.3 + (u - 0.42) * 0.8, 0.2), 0.011, 6); b.rod(u > 0.5 ? s.red : s.rubber, top(u - 0.045, 0.3 + (u - 0.42) * 0.8, 0.2), top(u + 0.045, 0.3 + (u - 0.42) * 0.8, 0.2), 0.02, 8); }
    } else { for (const u of [0.72, 0.8, 0.88, 0.96]) b.rod(s.dark, top(u, 0.6, 0.01), top(u, 0.6, 0.045), 0.02, 8); b.rod(s.rubber, top(0.42, 0.62, 0.03), top(0.6, 0.62, 0.03), 0.025, 8); }
  }
  // Frames around windows and door; instruments above them.
  for (const x of [-4.2, 4.2]) front.frame(s.dark, x, 19, 3.72, 1.72, 0.06, 0.05); front.frame(pale, 0, 18.5, 3.24, 3.24, 0.12, 0.05);
  b.box(shell, [11.9, 0.26, 0.14], [0, 20.24, 49.07]); for (const [n, u] of (['knots', 'rudder', 'rpm', 'temp', 'bar', 'volt'] as const).flatMap((d, k) => [[d, -5.2 + k * 0.32], [d, 3.4 + k * 0.32]] as const)) front.dial(n, u, 20.24, 0.1, 0.13);
  for (const u of [-1, 0.1, 1.1]) front.sign(u === 0.1 ? 'plot' : 'data', u, 20.24, 0.2, 0.144, true);
  for (const u of [-1.96, 1.96]) { front.box(pale, u, 18.9, 0.5, 1.5, 0.07).sign('lights', u, 19.5, 0.05, 0.075, true).dial('knots', u, 19.25, 0.13, 0.06).sign('keys', u, 18.94, 0.15, 0.074); front.box(s.dark, u - 0.1, 18.5, 0.09, 0.34, 0.06, 0.07).box(s.dark, u + 0.1, 18.52, 0.14, 0.2, 0.03, 0.07); b.cable(s.rubber, front.at(u - 0.1, 18.33, 0.1), front.at(u + 0.1, 18.42, 0.09), 0.008, 0.16, 5); }

  // Port wall: chart table folded up under its lamp, lockers. Starboard: papers, clock, fire panel, seats folded away.
  for (const w of [port, star]) { w.rod(wood, [50.4, 18.06, 0.09], [63.6, 18.06, 0.09], 0.024, 10); for (let z = 50.6; z < 63.6; z += 1.3) w.rod(s.steel, [z, 18.06, 0], [z, 18.06, 0.09], 0.012, 6); for (const [y, r] of [[20.3, 0.03], [20.22, 0.022], [20.15, 0.03]] as const) w.rod(pale, [49.2, y, 0.05], [64, y, 0.05], r, 8); for (let z = 50; z < 64; z += 1.8) w.box(s.steel, z, 20.22, 0.03, 0.26, 0.09); w.box(pale, 56.4, 19.2, 0.05, 2, 0.045).box(pale, 60, 19.2, 0.05, 2, 0.045); }
  port.box(wood, 52.5, 18.95, 1.9, 1.34, 0.05).sign('chart', 52.5, 18.95, 1.16, 0.054); port.rod(s.dark, [51.9, 19.75, 0.12], [53.1, 19.75, 0.12], 0.03, 8).box(s.bulbs, 52.5, 19.725, 1, 0.02, 0.03, 0.105);
  port.cabinet(pale, 58.1, 18.35, 2, 1.5, 3).sign('lights', 57.45, 19.6, 0.05, 0.125, true).sign('switches', 58.1, 19.3, 0.4, 0.126).sign('switches', 58.78, 19.3, 0.4, 0.126); port.box(s.red, 61.3, 19.1, 0.5, 0.7, 0.12).sign('fire', 61.3, 19.15, 0.2, 0.124).sign('name', 62.6, 19.2, 0.34);
  star.box(wood, 52.2, 19.1, 1.7, 1.2, 0.02).sign('papers', 52.2, 19.1, 1.12, 0.024); star.dial('volt', 54, 19.7, 0.15).dial('bar', 54.4, 19.68, 0.12).sign('smoke', 54.2, 19.2, 0.22);
  star.box(pale, 58.2, 19.1, 1.7, 1, 0.09).sign('lights', 57.9, 19.45, 0.05, 0.094, true).sign('switches', 57.75, 19.05, 0.55, 0.094).sign('data', 58.6, 19.15, 0.36, 0.096, true).sign('keys', 58.6, 18.82, 0.14, 0.094);
  for (const u of [60.9, 61.7, 62.5]) { star.box(s.dark, u, 17.75, 0.56, 0.5, 0.09, 0.01).box(s.rubber, u, 17.76, 0.5, 0.42, 0.03, 0.1).box(s.dark, u, 18.62, 0.5, 0.42, 0.07); star.rod(s.steel, [u - 0.24, 17.5, 0.06], [u + 0.24, 17.5, 0.06], 0.014, 6); }
  // Back wall: lockers and pigeonholes for the signal flags, a lifebuoy.
  back.cabinet(pale, -5.1, 17.1, 1.5, 1.9, 2); back.box(s.dark, -2.85, 18.9, 1.1, 1, 0.01); for (let r = 0; r <= 4; r++) back.box(wood, -2.85, 18.4 + r * 0.25, 1.14, 0.025, 0.12); for (let c = 0; c <= 5; c++) back.box(wood, -3.41 + c * 0.224, 18.9, 0.025, 1.02, 0.12);
  for (let n = 0; n < 20; n++) back.box([s.red, s.yellow, pale, shell, s.rubber][(n * 7) % 5]!, -3.3 + (n % 5) * 0.224, 18.47 + Math.floor(n / 5) * 0.25, 0.15, 0.1, 0.08 + (n % 3) * 0.01);
  back.sign('deck-5', -5.1, 19.7, 0.3); stage.putProp(b, 'lifebuoy', port.at(55, 19, 0.09), -Math.PI / 2, 0.8);
  // Flush lamps in the ceiling and grilles for the air.
  for (const [x, z, power] of [[-2.4, 52.5, 7.5], [2.4, 57.3, 7.5], [-2.4, 60.9, 7.5], [2.4, 51.3, 0], [-2.4, 57.3, 0], [2.4, 61.5, 0]] as const) { b.box(pale, [1.2, 0.03, 0.34], [x, 20.39, z]); if (power) b.box(s.bulbs, [1.08, 0.012, 0.04], [x, 20.372, z - 0.07]).box(s.bulbs, [1.08, 0.012, 0.04], [x, 20.372, z + 0.07]); else for (let n = 0; n < 7; n++) b.box(s.dark, [1.08, 0.01, 0.018], [x, 20.374, z - 0.12 + n * 0.04]); if (power) stage.lamp([x, 19.4, z], 0xffe2bd, power); }
  return b.build();
}
