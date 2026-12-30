import { CatmullRomCurve3, Color, Group, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferGeometry, type Material } from 'three';
import type { V3 } from '../sim/solid';
import { chamfered, emergency, glsl, needles, props, RoomBatch, Side, split, type Shared } from './ship-inside-kit';
import type { SignName } from './ship-inside-signs';
import type { Stage } from './stage';

/** The bridge: a room that people left an hour ago. Consoles under the windows, instruments above them, everything else on the walls; the floor stays free. */
export function bridge(stage: Stage, s: Shared, walls: BufferGeometry): Group {
  const { room, steel, dark, red, rubber, chrome, black, wood } = s, photo = room.photo.bind(room), group = new Group(), seen = () => group.visible, { game } = stage, on = () => (game.powerOff ? 0 : 1);
  room.shade(...game.level.boxes.filter((b) => b.id?.startsWith('room-ch')), { min: [2.4, 17, 49], max: [4.8, 17.95, 50.05] }, { min: [-5.2, 17, 49], max: [-2.8, 17.95, 50.05] });
  const near = glsl.corners([-6, 17, 49], [6, 20.4, 64.01], 0.9, 0.6).replace('step(0.5, aN) * 99.0', 'step(0.5, aN) * 99.0 + step(63.9, W.z) * vec3(0.0, 0.0, 99.0)');
  const parts = split(walls, (n) => n.y > 0.5 ? 'floor' : n.y < -0.5 ? 'roof' : 'sides');
  const materials: Record<string, MeshStandardMaterial> = {
    sides: photo('paint', { size: 2.4, tint: 0xaaaca4, paint: 1, metal: 0, relief: 0.3, extra: `${glsl.cabin}${near}` }),
    // Deckhead of long pressed panels.
    roof: photo('paint', { size: 2.4, tint: 0xa3a49c, paint: 1, metal: 0, relief: 0.1, extra: `{ float a = texture2D(pWear, W.xz * 0.17).r, e = abs(fract(W.z / 0.3) - 0.5) * 0.3, w = fwidth(W.z), x = abs(fract(W.x / 3.0 + 0.5) - 0.5) * 3.0; albedo = pTint * (0.8 + 0.25 * a); metal = 0.0; rough = 0.78; shade = 1.0; albedo *= 1.0 - 0.55 * max(smoothstep(0.138 - w, 0.146, e), smoothstep(0.012 + w, 0.006, x)); pLean.z += smoothstep(0.12, 0.146, e) * sign(fract(W.z / 0.3) - 0.5) * 0.5; albedo = mix(albedo, albedo * vec3(0.8, 0.7, 0.52), smoothstep(0.5, 0.7, a) * 0.5); }${near}` }),
    // Linoleum: speckled, waxed, dull and scratched along the way that everybody takes.
    floor: photo('paint', { size: 3, tint: 0x44504f, paint: 1, metal: 0, relief: 0.05, extra: `{ float a = texture2D(pWear, W.xz * 0.11).r, b = texture2D(pWear, W.xz * 0.7).r, c = texture2D(pWear, W.xz * 2.3).b, d = texture2D(pWear, W.xz * 7.0).r, w = fwidth(W.x) + fwidth(W.z), fade = smoothstep(0.02, 0.004, w);
      albedo = pTint * (0.8 + 0.3 * b) * (1.0 + (c - 0.5) * 0.7 * fade); metal = 0.0; shade = 1.0; float e = abs(fract(W.x / 2.0) - 0.5) * 2.0; albedo *= 1.0 - 0.5 * smoothstep(0.992 - w, 0.996, e); rough = 0.24 + b * 0.14;
      float way = max(smoothstep(2.2, 0.8, abs(W.x)) * smoothstep(62.0, 60.0, W.z), smoothstep(1.6, 0.5, abs(W.z - 61.5))), worn = way * smoothstep(0.35, 0.65, a * 0.5 + b * 0.5); albedo = mix(albedo, albedo * 1.5 + 0.012, worn * 0.6); rough = mix(rough, 0.46, worn);
      float s1 = texture2D(pWear, vec2(W.x * 0.6 + W.z * 0.2, W.z * 5.0)).r, s2 = texture2D(pWear, vec2(W.x * 6.0, W.z * 0.5 - W.x * 0.3) + 0.4).r, marks = max(smoothstep(0.86, 0.9, s1), smoothstep(0.87, 0.9, s2)); albedo = mix(albedo, vec3(0.01), marks * 0.55); rough += marks * 0.2;
      float wet = smoothstep(0.75, 0.77, b * 0.65 + d * 0.02 + a * 0.33 + smoothstep(52.0, 49.4, W.z) * smoothstep(1.9, 0.6, abs(W.x)) * 0.36); albedo *= 1.0 - wet * 0.4; rough = mix(rough, 0.05, wet); }${glsl.stripes('smoothstep(63.68, 63.7, W.z) * step(-2.0, W.x)')}${near}` }, true),
  };
  for (const [name, g] of Object.entries(parts)) { const m = stage.add(new Mesh(g, materials[name]!)); room.watch(m, () => group, name === 'floor' ? 17 : undefined); }

  const b = new RoomBatch(), prop = props(s, b), front = new Side(b, s, 'z', 49, 1), port = new Side(b, s, 'x', 6, -1), star = new Side(b, s, 'x', -6, 1), back = new Side(b, s, 'z', 64, -1);
  const shell = s.paint(0x5c6a6a, 1.4), desk = s.paint(0x191c1d), pale = s.paint(0x9b9d8f, 1.4), shade = s.paint(0x30383a);
  const screen = radar(stage, on); room.lamp([-4.6, 18.45, 50.1], 0x58d8a0, 1.6, on); room.lamp([3.6, 18.45, 50.1], 0x7fc0c8, 1.5, on);
  // Two consoles under the windows, no deeper than the old ones: the wheel to port, radar and chart plotter to starboard.
  const live: Mesh[] = [];
  for (const x of [3.6, -4]) {
    // The outline lies in Z and Y and is pushed out along -X; the foot is set back for the toes.
    b.cut(shell, [[0.02, 0.1], [0.84, 0.1], [0.98, 0.18], [1.05, 0.8], [1.05, 0.9], [0.42, 1.1], [0.02, 1.1]], 2.4, [x + 1.2, 17, 49], [0, 0, 1], [0, 1, 0]); b.box(desk, [2.34, 0.1, 0.76], [x, 17.05, 49.42]);
    for (const e of [-1.19, 1.19]) b.cut(shade, [[0, 0], [0.92, 0], [1.02, 0.14], [1.09, 0.8], [1.09, 0.93], [0.44, 1.14], [0, 1.14]], 0.03, [x + e + 0.015, 17, 49], [0, 0, 1], [0, 1, 0]);
    // Doors with louvres, latches and hinges; a rail to hold on to in a swell, with a red night strip under it.
    const lean = Math.atan2(0.07, 0.62); for (const e of [-0.78, 0, 0.78]) { const m = (y: number, o: number, u = 0) => new Matrix4().makeRotationX(lean).setPosition(x + e + u, 17 + y, 49.98 + (y - 0.18) * 0.113 + o); const p = (mat: Material, w: number, h: number, d: number, y: number, o: number, u = 0) => b.put(mat, chamfered(w, h, d), m(y, o, u)); p(shade, 0.72, 0.56, 0.018, 0.49, 0.008); for (let k = 0; k < 7; k++) p(black, 0.5, 0.012, 0.008, 0.28 + k * 0.03, 0.02); p(chrome, 0.05, 0.05, 0.02, 0.62, 0.02, 0.27); }
    b.rod(steel, [x - 1.12, 17.86, 50.13], [x + 1.12, 17.86, 50.13], 0.017, 12); for (const e of [-1.1, 0, 1.1]) b.rod(steel, [x + e, 17.86, 50.04], [x + e, 17.86, 50.13], 0.012, 8); b.box(night(stage, s), [2.2, 0.012, 0.02], [x, 17.8, 50.06]);
    // The sloping top with what lies on it.
    const slope = Math.atan2(0.2, 0.63), top = (u: number, k: number, lift = 0): V3 => [x + u, 17.9 + (k / 0.63) * 0.2 + lift * Math.cos(slope), 50.05 - k + lift * Math.sin(slope)], flat = (u: number, k: number, lift: number) => new Matrix4().makeRotationX(-Math.PI / 2 + slope).setPosition(...top(u, k, lift));
    const lay = (name: SignName, u: number, k: number, high: number) => b.put(s.signs.print, s.signs.quad(name, high), flat(u, k, 0.02)), slab = (m: Material, u: number, k: number, w: number, d: number, h: number, lift = 0) => b.put(m, chamfered(w, d, h), flat(u, k, lift + h / 2));
    slab(desk, 0, 0.31, 2.3, 0.56, 0.014);
    for (const [u, w] of [[-0.76, 0.68], [0, 0.68], [0.76, 0.68]] as const) { slab(shade, u, 0.31, w, 0.5, 0.012, 0.004); for (const a of [-1, 1]) for (const c of [-1, 1]) b.rod(chrome, top(u + a * (w / 2 - 0.02), 0.31 + c * 0.23, 0.014), top(u + a * (w / 2 - 0.02), 0.31 + c * 0.23, 0.02), 0.007, 6); }
    const knob = (u: number, k: number, r = 0.018, m: Material = black) => b.rod(m, top(u, k, 0.015), top(u, k, 0.05), r, 14, r * 0.8).rod(chrome, top(u, k, 0.05), top(u, k, 0.052), r * 0.5, 10), lamps = (u: number, k: number, count: number, step = 0.045) => { for (let n = 0; n < count; n++) b.put(s.signs.lit, s.signs.quad('lights', 0.02), flat(u + n * step, k, 0.021)); };
    if (x > 0) {
      lay('keys', -0.76, 0.16, 0.15); for (let n = 0; n < 6; n++) knob(-1.02 + n * 0.1, 0.44); lamps(-0.92, 0.33, 2, 0.24); lay('keys', 0.76, 0.42, 0.14); for (let n = 0; n < 5; n++) knob(0.56 + n * 0.1, 0.16, 0.014, n === 2 ? red : black); lay('rudder', 0, 0.47, 0.15); lay('rpm', -0.2, 0.47, 0.13); lay('knots', 0.2, 0.47, 0.13);
      // A small wheel, as ships of this age have, and the throttles beside it.
      const tilt = new Matrix4().makeRotationX(-0.35).setPosition(x, 18.17, 49.98); b.rod(dark, [x, 17.94, 49.78], [x, 18.17, 49.94], 0.05, 14).rod(dark, [x, 18.15, 49.93], [x, 18.18, 49.99], 0.055, 16); b.put(rubber, new TorusGeometry(0.21, 0.019, 10, 36), tilt); for (const a of [0.5, 2.6, 4.71]) { const q = (r: number) => new Vector3(Math.cos(a) * r, Math.sin(a) * r, 0).applyMatrix4(tilt).toArray(); b.rod(chrome, q(0), q(0.21), 0.011, 8); }
      for (const u of [0.3, 0.42]) { slab(black, u, 0.24, 0.085, 0.3, 0.05); b.rod(chrome, top(u, 0.18 + (u - 0.3) * 0.7, 0.04), top(u, 0.24 + (u - 0.3) * 0.9, 0.2), 0.009, 8); b.rod(u > 0.35 ? red : rubber, top(u - 0.045, 0.24 + (u - 0.3) * 0.9, 0.2), top(u + 0.045, 0.24 + (u - 0.3) * 0.9, 0.2), 0.02, 12); }
    } else { lay('keys', -0.76, 0.14, 0.14); lay('keys', 0, 0.14, 0.12); for (let n = 0; n < 6; n++) { knob(-1.02 + n * 0.1, 0.3, 0.013); knob(0.5 + n * 0.1, 0.42, 0.016, n === 4 ? red : black); } lamps(0.62, 0.3, 2, 0.26); b.put(black, new SphereGeometry(0.035, 16, 10), new Matrix4().setPosition(...top(0.27, 0.16, 0.015))); lay('keys', 0.76, 0.14, 0.13); lamps(-0.12, 0.3, 1); }
    // Three hooded monitors stand at the back, below the line of sight.
    for (const [u, name, w] of (x > 0 ? [[-0.78, 'data', 0.5], [0, 'data', 0.42], [0.78, 'plot', 0.5]] : [[-0.72, 'radar', 0.56], [0.05, 'plot', 0.5], [0.8, 'data', 0.5]]) as [number, SignName, number][]) {
      const h = w * (name === 'radar' ? 0.86 : 0.68), m = (lift: number) => new Matrix4().makeRotationX(-0.28).setPosition(x + u, 18.12 + h / 2, 49.3 + lift), slabbed = (mat: Material, a: number, c: number, d: number, lift: number) => b.put(mat, chamfered(a, c, d), m(lift));
      slabbed(black, w + 0.05, h + 0.05, 0.08, -0.045); b.put(shade, chamfered(w + 0.09, 0.02, 0.15), m(0.02).multiply(new Matrix4().makeTranslation(0, h / 2 + 0.035, 0))); b.rod(dark, [x + u, 18.05, 49.25], [x + u, 18.2, 49.24], 0.05, 12);
      if (name === 'radar') { const q = new Mesh(new PlaneGeometry(w, h), screen); q.applyMatrix4(m(0.004)); live.push(q); } else b.put(s.signs.lit, s.signs.quad(name, h * (name === 'data' || name === 'plot' ? 0.92 : 1)), m(0.004)); }
  }
  // What lies on them: glasses, a mug with coffee, a log book, a thermos.
  const mug = (at: V3, m: Material = s.white) => { b.put(m, new LatheGeometry([[0, 0], [0.036, 0], [0.04, 0.01], [0.041, 0.09], [0.037, 0.09], [0.035, 0.012]].map(([r, y]) => new Vector2(r, y)), 24), new Matrix4().setPosition(...at)).put(m, new TorusGeometry(0.024, 0.006, 8, 16, 3.6).rotateZ(-1.8), new Matrix4().makeTranslation(at[0] + 0.045, at[1] + 0.045, at[2])).rod(black, [at[0], at[1] + 0.05, at[2]], [at[0], at[1] + 0.072, at[2]], 0.036, 16); };
  mug([2.62, 17.92, 49.99], red); prop('binoculars', [-3.05, 17.97, 49.9], 2.2, 1); prop('notebook', [4.5, 17.99, 49.85], [0.3, 0.2, 0], 0.7);
  // Windows with rounded steel frames, bolts, frost in their corners and wipers; the door between them.
  const frost = room.dress(new MeshStandardMaterial({ color: 0xb8ccd6, roughness: 0.35, transparent: true, emissive: 0x0a141a })); frost.onBeforeCompile = frosted(frost);
  for (const x of [-4.2, 4.2]) { front.frame(shade, x, 19, 3.8, 1.8, 0.1, 0.07).frame(rubber, x, 19, 3.64, 1.64, 0.03, 0.085); for (const y of [18.14, 19.86]) front.bolts(chrome, [x - 1.8, y, 0.07], [x + 1.8, y, 0.07], 16, 0.012); for (const e of [-1, 1]) front.bolts(chrome, [x + e * 1.86, 18.3, 0.07], [x + e * 1.86, 19.7, 0.07], 7, 0.012);
    const rim = new Mesh(new PlaneGeometry(3.6, 1.6, 1, 1), frost); rim.position.set(x, 19, 48.99); live.push(rim);
    for (const e of [-0.9, 0.9]) b.box(dark, [0.12, 0.09, 0.08], [x + e, 19.86, 49.08]).rod(steel, [x + e, 19.82, 48.95], [x + e - 0.42, 18.45, 48.95], 0.009, 8).beam(rubber, [x + e - 0.2, 18.36, 48.95], [x + e - 0.66, 18.6, 48.95], 0.02, 0.03); }
  front.frame(pale, 0, 18.5, 3.24, 3.24, 0.12, 0.07).frame(rubber, 0, 18.5, 3.02, 3.02, 0.02, 0.09).box(steel, 0, 17.006, 3, 0.012, 0.3); for (const y of [17.6, 18.5, 19.4]) front.box(steel, 1.56, y, 0.1, 0.16, 0.05, 0.07); front.box(steel, 0, 20.09, 3.4, 0.06, 0.1, 0.02);
  // The instrument board above the windows, leaning towards the helmsman.
  b.cut(shell, [[0, 19.93], [0.05, 19.93], [0.15, 20.05], [0.15, 20.4], [0, 20.4]], 11.96, [5.98, 0, 49], [0, 0, 1], [0, 1, 0]);
  for (const [x, flip] of [[-4.2, 1], [4.2, -1]] as const) (['knots', 'rudder', 'rpm', 'temp', 'bar', 'volt'] as const).forEach((d, k) => front.dial(d, x + flip * (-1.45 + k * 0.32), 20.23, 0.12, 0.15)); for (const u of [-3.4, -2.6, 2.6, 3.4]) front.sign('data', u + Math.sign(u) * 2.05, 20.23, 0.23, 0.156, true);
  for (const u of [-0.9, 0.9]) front.sign('plot', u, 20.23, 0.24, 0.156, true); front.dial('rudder', 0, 20.23, 0.15, 0.15).sign('lights', 0.42, 20.23, 0.03, 0.156, true).sign('lights', -0.42, 20.23, 0.03, 0.156, true);
  // Between door and windows: radios with handsets on coiled cords.
  for (const u of [-1.96, 1.96]) { front.box(pale, u, 18.75, 0.52, 1.9, 0.07).box(black, u, 19.32, 0.44, 0.24, 0.08, 0.07).sign('lights', u + 0.04, 19.38, 0.03, 0.155, true).box(s.amber, u + 0.05, 19.29, 0.16, 0.05, 0.004, 0.15); for (const k of [-0.16, 0.15, 0.19]) front.rod(chrome, [u + k, 19.27, 0.15], [u + k, 19.27, 0.175], 0.016, 12); for (let k = 0; k < 9; k++) front.box(shade, u - 0.13 + k * 0.012, 19.38, 0.005, 0.07, 0.004, 0.15); front.dial('volt', u, 18.95, 0.1, 0.06).sign('keys', u, 18.72, 0.12, 0.074);
    front.box(black, u - 0.14, 18.36, 0.09, 0.26, 0.04, 0.07).box(black, u - 0.14, 18.46, 0.07, 0.07, 0.05, 0.1).box(black, u - 0.14, 18.27, 0.07, 0.07, 0.05, 0.1); coil(b, rubber, front.at(u - 0.14, 18.22, 0.11), front.at(u + 0.14, 18.5, 0.09), 0.42); }
  // Side windows look out over the ice; the shaker below them, papers between.
  const view = outlook(stage, s);
  for (const w of [port, star]) {
    for (const u of [51, 53.1]) { const glass = new Mesh(new PlaneGeometry(1.56, 1.16), view); glass.applyMatrix4(w.matrix(u, 19.05, 0.02)); live.push(glass); w.frame(shade, u, 19.05, 1.76, 1.36, 0.1, 0.09).frame(rubber, u, 19.05, 1.58, 1.18, 0.025, 0.07); for (const y of [18.42, 19.68]) w.bolts(chrome, [u - 0.8, y, 0.09], [u + 0.8, y, 0.09], 8, 0.012); for (const e of [-1, 1]) w.bolts(chrome, [u + e * 0.83, 18.6, 0.09], [u + e * 0.83, 19.5, 0.09], 5, 0.012); }
    w.rod(wood, [49.3, 18.06, 0.1], [63.7, 18.06, 0.1], 0.024, 14); for (let z = 49.6; z < 63.7; z += 1.17) w.rod(steel, [z, 18.06, 0], [z, 18.06, 0.1], 0.012, 8).rod(steel, [z, 18.06, 0], [z, 18.06, 0.012], 0.035, 12);
    for (const [y, r, m] of [[20.3, 0.03, pale], [20.22, 0.022, s.copper], [20.15, 0.03, pale], [20.08, 0.014, rubber]] as const) w.rod(m, [49.2, y, 0.05], [64, y, 0.05], r, 10); for (let z = 50; z < 64; z += 1.8) w.box(steel, z, 20.2, 0.03, 0.3, 0.09);
    w.box(shade, 56.4, 18.35, 1.4, 0.34, 0.1).rod(steel, [55.8, 18.55, 0.05], [57, 18.55, 0.05], 0.012, 6); for (let k = 0; k < 6; k++) w.box(black, 55.85 + k * 0.22, 18.35, 0.16, 0.22, 0.006, 0.1);
  }
  port.box(wood, 56.4, 19.25, 1.5, 1.08, 0.03).sign('chart', 56.4, 19.25, 0.94, 0.034).rod(dark, [55.9, 19.88, 0.13], [56.9, 19.88, 0.13], 0.028, 12).box(s.bulbs, 56.4, 19.855, 0.8, 0.012, 0.03, 0.115); room.lamp(port.at(56.4, 19.8, 0.25), 0xffcf90, 2.6, on);
  port.cabinet(pale, 58.6, 18.35, 2, 1.5, 3).sign('lights', 57.95, 19.6, 0.05, 0.125, true).sign('switches', 58.6, 19.3, 0.4, 0.126).sign('switches', 59.28, 19.3, 0.4, 0.126); port.box(red, 60.5, 19.1, 0.5, 0.7, 0.12).sign('fire', 60.5, 19.15, 0.2, 0.124).sign('name', 63.2, 19.3, 0.3);
  prop('fire-alarm', port.at(61.05, 19.05, 0), -Math.PI / 2, 1.3); prop('life-jacket', port.at(61.75, 18.85, 0.09), -Math.PI / 2, 0.85); prop('life-jacket', port.at(62.4, 18.85, 0.09), -Math.PI / 2, 0.85); for (const u of [61.75, 62.4]) port.rod(steel, [u, 19.32, 0], [u, 19.32, 0.12], 0.01, 6);
  room.lamp([5.1, 18.35, 57.5], 0xffc27a, 0.9, on);
  // Shelf of manuals behind a bar, then papers, the clock, the calendar.
  star.box(shade, 57.8, 18.62, 1.5, 0.03, 0.15).box(shade, 57.8, 19.12, 1.5, 0.03, 0.15).box(black, 57.8, 18.87, 1.5, 0.48, 0.01); for (const y of [18.83, 19.33]) for (const e of [-0.37, 0.37]) star.sign('spines', 57.8 + e, y - 0.02, 0.185 * (y > 19 ? 1 : 1), 0.13).box(black, 57.8 + e, y - 0.02, 0.72, 0.17, 0.12, 0.008); for (const e of [-0.75, 0.75]) star.box(shade, 57.8 + e, 18.98, 0.03, 0.8, 0.15); star.rod(s.brass, [57.05, 18.72, 0.145], [58.55, 18.72, 0.145], 0.006, 8).rod(s.brass, [57.05, 19.22, 0.145], [58.55, 19.22, 0.145], 0.006, 8);
  star.box(wood, 59.6, 19.1, 1.5, 1.05, 0.02).sign('papers', 59.45, 19.1, 0.7, 0.024).sign('watch', 60.05, 19.3, 0.36, 0.026).sign('orders', 60.05, 18.88, 0.34, 0.028).sign('calendar', 60.75, 19.2, 0.42).sign('smoke', 56.4, 19.1, 0.24); star.dial('volt', 56.2, 19.65, 0.13).dial('bar', 56.6, 19.65, 0.13); prop('clipboard', star.at(61.35, 19.05, 0.02), [0, Math.PI / 2, Math.PI / 2], 1);
  star.box(pale, 62.6, 19.1, 1.4, 1, 0.09).sign('lights', 62.3, 19.45, 0.05, 0.094, true).sign('switches', 62.2, 19.05, 0.55, 0.094).sign('data', 62.95, 19.15, 0.36, 0.096, true).sign('keys', 62.95, 18.82, 0.14, 0.094);
  // Back wall: coats on hooks, pigeonholes with signal flags, a lifebuoy, a locker.
  back.box(wood, -5, 18.95, 1.7, 0.1, 0.025); [s.orange, s.navy, s.navy].forEach((_, k) => { const u = -5.55 + k * 0.52, m = [s.stage.photo('snow-crust', { size: 0.5, tint: 0x9c3c10, paint: 1, own: true, metal: 0, relief: 0.4 }), s.navy, s.stage.photo('snow-crust', { size: 0.5, tint: 0x8a7414, paint: 1, own: true, metal: 0, relief: 0.4 })][k]!; back.rod(s.brass, [u, 18.95, 0.02], [u, 18.97, 0.09], 0.01, 8); b.put(room.dress(m), coat(k), back.matrix(u, 18.93, 0.012)); });
  back.box(black, -2.95, 18.95, 1.1, 1, 0.01); for (let r = 0; r <= 4; r++) back.box(wood, -2.95, 18.45 + r * 0.25, 1.14, 0.022, 0.14); for (let c = 0; c <= 5; c++) back.box(wood, -3.51 + c * 0.224, 18.95, 0.022, 1.02, 0.14); for (let k = 0; k < 20; k++) if (k % 7 !== 3) for (const f of [0, 1]) back.rod([red, s.yellow, pale, s.blue, s.cloth][(k * 7 + f * 2) % 5]!, [-3.45 + (k % 5) * 0.224 + f * 0.09, 18.52 + Math.floor(k / 5) * 0.25, 0.02], [-3.45 + (k % 5) * 0.224 + f * 0.09, 18.52 + Math.floor(k / 5) * 0.25, 0.11], 0.042, 12);
  back.cabinet(shell, -3, 17.12, 1.5, 1.05, 2).sign('deck-5', -5, 19.75, 0.26).sign('station', -3, 19.75, 0.22);
  // Rubber mats where the watch stands.
  for (const x of [3.6, -4]) { b.box(rubber, [2.5, 0.016, 1.15], [x, 17.008, 50.85]); for (let k = 0; k < 28; k++) b.box(rubber, [2.44, 0.012, 0.016], [x, 17.02, 50.32 + k * 0.04]); }
  // Lamps: a few dim tubes, the rest is off for the night; red lamps by the door; grab rails under the ceiling.
  for (const [x, z, power] of [[-2.4, 53.2, 15], [2.4, 57.2, 17], [-2.8, 60.8, 17], [2.4, 52.2, 0], [-2.4, 57.2, 0], [3.4, 61.6, 13]] as const) { b.box(pale, [1.3, 0.05, 0.36], [x, 20.375, z]); for (const e of [-0.09, 0.09]) { b.rod(power ? s.bulbs : s.white, [x - 0.58, 20.335, z + e], [x + 0.58, 20.335, z + e], 0.018, 10); } for (let k = -5; k <= 5; k++) b.box(steel, [0.008, 0.03, 0.3], [x + k * 0.115, 20.31, z]); if (power) { room.lamp([x, 20.1, z], 0xffe6c8, power * 1.05, on); stage.lamp([x, 19.5, z], 0xffe6c8, 3.4); } }
  for (const x of [-1.9, 1.9]) { front.rod(dark, [x, 19.78, 0.07], [x, 19.78, 0.09], 0.06, 16); b.rod(night(stage, s), front.at(x, 19.78, 0.09), front.at(x, 19.78, 0.13), 0.045, 14, 0.03); } room.lamp([0, 19.7, 49.7], 0xff2a12, 3.2, on); room.lamp([3.6, 17.6, 50.5], 0xff2a12, 0.9, on); room.lamp([-4, 17.6, 50.5], 0xff2a12, 0.9, on);
  for (const x of [-3.6, 0, 3.6]) { b.rod(steel, [x, 20.29, 50.4], [x, 20.29, 59.6], 0.018, 12); for (let z = 50.5; z < 60; z += 1.5) b.rod(steel, [x, 20.29, z], [x, 20.4, z], 0.012, 8).rod(steel, [x, 20.385, z], [x, 20.4, z], 0.035, 12); }
  for (const [x, z] of [[0, 55], [-4.6, 58.6], [4.6, 54.6]] as const) { b.rod(pale, [x, 20.33, z], [x, 20.4, z], 0.16, 26).rod(dark, [x, 20.325, z], [x, 20.33, z], 0.12, 24); for (const r of [0.05, 0.09, 0.13]) b.put(pale, new TorusGeometry(r, 0.008, 6, 26).rotateX(Math.PI / 2), new Matrix4().makeTranslation(x, 20.322, z)); }
  emergency(s, b, back, -4.6, 20.05, 0xff6a40, 18); emergency(s, b, front, 0, 19.9, 0x58d890, 9);
  group.add(b.build(), needles(s, seen), ...live); return group;
}

/** Red lamps that spare the eyes at night. */
const nights = new WeakMap<Shared, MeshStandardMaterial>();
function night(stage: Stage, s: Shared) { let m = nights.get(s); if (!m) { const made = m = new MeshStandardMaterial({ color: 0x300604, emissive: 0xff2410, emissiveIntensity: 2.2 }); nights.set(s, m); stage.each(({ seconds }) => { made.emissiveIntensity += ((stage.game.powerOff ? 0 : 2.2) - made.emissiveIntensity) * Math.min(1, seconds * 5); }); } return m; }
/** A coiled cord that hangs through. */
function coil(b: RoomBatch, m: Material, from: V3, to: V3, sag: number) {
  const a = new Vector3(...from), d = new Vector3(...to), line = (t: number) => a.clone().lerp(d, t).setY(a.y + (d.y - a.y) * t - sag * 4 * t * (1 - t)), p: Vector3[] = [];
  for (let k = 0; k <= 260; k++) { const t = k / 260, c = line(t), dir = line(Math.min(1, t + 0.01)).sub(line(Math.max(0, t - 0.01))).normalize(), side = new Vector3(0, 0, 1), up = dir.clone().cross(side); p.push(c.addScaledVector(side, Math.cos(k * 0.75) * 0.011).addScaledVector(up, Math.sin(k * 0.75) * 0.011)); }
  b.put(m, new TubeGeometry(new CatmullRomCurve3(p), 420, 0.0035, 5), new Matrix4());
}
/** A coat on a hook: shoulders, folds, a hood; flat against the wall. */
function coat(k: number): BufferGeometry {
  const g = new LatheGeometry([[0.03, 0], [0.09, -0.03], [0.17, -0.1], [0.2, -0.3], [0.19, -0.6], [0.23, -0.95], [0.24, -1], [0.2, -1]].map(([r, y]) => new Vector2(r, y)), 48), p = g.attributes.position!;
  for (let n = 0; n < p.count; n++) { const x = p.getX(n), y = p.getY(n), z = p.getZ(n), a = Math.atan2(z, x), low = Math.min(1, -y * 1.4), f = 1 + low * (0.1 * Math.sin(a * 9 + k + y * 2) + 0.05 * Math.sin(a * 17 + y * 5)); p.setXYZ(n, x * f, y + 0.02 * Math.sin(a * 5 + k), Math.max(0, z * f * 0.36 + 0.055)); }
  g.computeVertexNormals(); return g;
}
/** Frost that grows from the edges of a window; the middle is clear. */
function frosted(m: MeshStandardMaterial): MeshStandardMaterial['onBeforeCompile'] {
  const before = m.onBeforeCompile.bind(m); m.customProgramCacheKey = () => 'room frost';
  return (sh, r) => { before(sh, r); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPane;').replace('#include <project_vertex>', '#include <project_vertex>\nvPane = uv;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPane;').replace('#include <map_fragment>', 'vec2 pe = min(vPane, 1.0 - vPane) * vec2(3.6, 1.6); vec2 pr = mat2(0.8, 0.6, -0.6, 0.8) * vRoom.xy; float pa = texture2D(pWear, vRoom.xy * 0.21).r, pb = texture2D(pWear, pr * 0.9).r, pc = texture2D(pWear, vRoom.xy * 3.1).r * 0.6 + texture2D(pWear, pr * 4.7).r * 0.4, pk = smoothstep(0.3, 0.0, min(pe.x, pe.y) - (pa - 0.45) * 0.4 - (pb - 0.5) * 0.25 + smoothstep(0.0, 0.5, vPane.y) * 0.1); diffuseColor.a = pk * pk * (0.55 + 0.45 * smoothstep(0.3, 0.7, pc));'); };
}
/** The night outside the side windows: ice to the horizon, stars and the aurora, seen in the right direction from everywhere in the room, with frost at the edges and the room's own light on the glass. */
function outlook(stage: Stage, s: Shared): ShaderMaterial {
  const m = new ShaderMaterial({ uniforms: { uNoise: s.room.uniforms.pWear!, uTime: { value: 0 }, uRoom: s.room.uniforms.uRoom!, uRoomPower: s.room.uniforms.uRoomPower! },
    vertexShader: 'varying vec3 w; varying vec2 u; varying vec3 n; void main(){ u = uv; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; varying vec2 u; varying vec3 n; uniform sampler2D uNoise; uniform float uTime, uRoomPower; uniform samplerCube uRoom;
      float no(vec2 p) { return texture2D(uNoise, p).r; }
      void main() { vec3 d = normalize(w - cameraPosition), c; float up = d.y, a = atan(d.z, d.x);
        if (up > 0.0) { c = mix(vec3(0.03, 0.055, 0.075), vec3(0.006, 0.011, 0.02), smoothstep(0.0, 0.5, up)); vec2 st = floor(vec2(a * 220.0, up * 260.0)); float h = fract(sin(dot(st, vec2(12.9, 78.2))) * 43758.5); c += step(0.9975, h) * smoothstep(0.02, 0.2, up) * vec3(0.5, 0.6, 0.7) * h;
          for (int k = 0; k < 3; k++) { float f = float(k), base = 0.1 + 0.09 * f + 0.1 * (no(vec2(a * 0.16 + f * 0.3, uTime * 0.004 + f)) - 0.5) * 2.0, r = up - base, rays = no(vec2(a * 2.3 + f, uTime * 0.012 + up * 0.1)) * 0.7 + no(vec2(a * 9.0, uTime * 0.02 + f)) * 0.3; float glow = smoothstep(-0.02, 0.015, r) * exp(-max(r, 0.0) * (9.0 - f * 2.0)) * smoothstep(0.3, 0.75, rays); c += glow * mix(vec3(0.07, 0.5, 0.26), vec3(0.22, 0.1, 0.36), smoothstep(0.05, 0.3, r)) * (0.6 - 0.12 * f); } }
        else { vec2 q = cameraPosition.xz + d.xz / max(0.004, -up) * 17.0; float far = smoothstep(0.0, 0.12, -up), i = no(q * 0.011) * 0.6 + no(q * 0.07) * 0.4; c = mix(vec3(0.035, 0.065, 0.08), mix(vec3(0.05, 0.075, 0.095), vec3(0.1, 0.14, 0.17), smoothstep(0.4, 0.6, i)), far); c += vec3(0.0, 0.02, 0.012) * (1.0 - far); }
        vec3 r = reflect(d, n); float fres = 0.05 + 0.95 * pow(1.0 - abs(dot(d, n)), 5.0); c = c * (1.0 - fres) + textureLod(uRoom, r, 1.0).rgb * fres * uRoomPower * 0.8;
        vec2 e = min(u, 1.0 - u) * vec2(1.56, 1.16); vec2 q2 = mat2(0.8, 0.6, -0.6, 0.8) * w.zy; float fa = no(w.zy * 0.23), fb = no(q2 * 1.1), fc = no(w.zy * 3.1) * 0.6 + no(q2 * 4.7) * 0.4, k = smoothstep(0.24, 0.0, min(e.x, e.y) - (fa - 0.45) * 0.3 - (fb - 0.5) * 0.2); k *= k * (0.6 + 0.4 * smoothstep(0.3, 0.7, fc)); c = mix(c, vec3(0.13, 0.17, 0.19) * (0.6 + fc) + textureLod(uRoom, n, 5.0).rgb * 0.5 * uRoomPower, k * 0.8);
        gl_FragColor = vec4(c, 1.0); }` });
  stage.each(({ time }) => { m.uniforms.uTime!.value = time; }); return m;
}
/** A radar picture that is being drawn: the sweep, the returns from ridges in the ice that fade behind it, rings and a heading line. */
function radar(stage: Stage, on: () => number): ShaderMaterial {
  const m = new ShaderMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uNoise: { value: stage.noise }, uTime: { value: 0 }, uOn: { value: 1 }, uTone: { value: new Color(0x3fd08a) } }, vertexShader: 'varying vec2 u; void main(){ u = (uv - .5) * vec2(2.33, 2.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 u; uniform sampler2D uNoise; uniform float uTime, uOn; uniform vec3 uTone; void main() { float r = length(u), a = atan(u.x, u.y), sweep = fract(a / 6.2832 - uTime * 0.36), w = fwidth(r); vec3 c = vec3(0.002, 0.006, 0.008); float in1 = smoothstep(0.93, 0.92, r), age = pow(1.0 - fract(uTime * 0.36 - a / 6.2832), 1.0);
      float n = texture2D(uNoise, u * 0.42 + 0.3).r * 0.6 + texture2D(uNoise, u * 2.3).r * 0.4, ridge = smoothstep(0.55, 0.62, n) * smoothstep(0.16, 0.3, r) * smoothstep(0.45, 0.6, texture2D(uNoise, u * 9.0).r + 0.1); float trail = pow(age, 2.2);
      c += in1 * (vec3(0.75, 0.62, 0.2) * ridge * (0.18 + trail) + uTone * trail * 0.12 + uTone * smoothstep(0.985, 1.0, age) * 0.7);
      for (int k = 1; k < 5; k++) c += in1 * uTone * 0.16 * (1.0 - smoothstep(w, w * 2.0, abs(r - float(k) * 0.228))); c += in1 * uTone * 0.3 * (1.0 - smoothstep(0.003, 0.008, abs(u.x))) * step(0.0, u.y); c += uTone * 0.35 * (1.0 - smoothstep(w, w * 2.5, abs(r - 0.93))) * step(0.5, fract(a * 11.459)); c += step(1.0, abs(u.x)) * uTone * 0.12 * step(0.55, fract(u.y * 7.0)) * step(0.4, fract(u.x * 31.0));
      gl_FragColor = vec4(c * uOn * 1.3, 1.0); }` });
  stage.each(({ time, seconds }) => { m.uniforms.uTime!.value = time; m.uniforms.uOn!.value += (on() - m.uniforms.uOn!.value) * Math.min(1, seconds * 6); }); return m;
}
