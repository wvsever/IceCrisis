import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, Points, PointsMaterial, ShaderMaterial, type Group } from 'three';
import type { V3 } from '../sim/solid';
import { caged, glsl, inRoom, RoomBatch, Side, split, tray, lagged, type Shared } from './ship-inside-kit';
import { glowTexture } from './effects';
import type { Stage } from './stage';

/** Cargo hold and the passage to the engine room: dark, cold, ribbed. */
export function hold(stage: Stage, s: Shared, walls: BufferGeometry): Group {
  const photo = inRoom(stage, [0.075, 0.095, 0.11]);
  const near = glsl.corners([-8, 1, 14], [8, 8, 40], 2.2, 0.38);
  const parts = split(walls, (n, p) => p.z > 40.05 ? (n.y > 0.5 ? 'passage-floor' : 'passage') : n.y > 0.5 ? 'floor' : n.y < -0.5 ? 'roof' : Math.abs(n.z) > 0.5 && p.y < 7.99 ? 'ends' : 'sides');
  const dado = `if (W.y < 2.6) { albedo *= vec3(0.5, 0.56, 0.6); } { float line = smoothstep(0.06, 0.04, abs(W.y - 2.62)); albedo = mix(albedo, vec3(0.3, 0.29, 0.25), line * 0.6 * grain); }`;
  const wet = 'float low = smoothstep(2.1, 0.9, W.y + (grain - 0.5) * 1.6); albedo *= 1.0 - low * 0.5; rough = mix(rough, 0.35, low * 0.6);';
  const paint = { size: 2.6, tint: 0x7f8d92, paint: 1, metal: 0.4 };
  const side = photo('paint', { ...paint, extra: `${dado}${glsl.seams(4, 1.95)}${glsl.runs(0.95)}${wet}${near}` });
  const materials: Record<string, typeof side> = {
    sides: side, passage: photo('paint', { ...paint, tint: 0x8f9994, extra: `${dado}${glsl.seams(1.4, 1.7)}${glsl.runs(0.7)}${wet}albedo *= 0.75;` }),
    ends: photo('corrugated', { size: 3.4, tint: 0x7d8b91, paint: 1, metal: 0.35, relief: 1.3, extra: `${dado}${glsl.runs(0.9)}${wet}${near}` }),
    roof: photo('paint', { ...paint, tint: 0x687478, extra: `${glsl.runs(0.5)}albedo *= 0.8;` }),
    'passage-floor': photo('tread', { size: 1, tint: 0x9aa0a0, extra: `${glsl.stripes('smoothstep(43.55, 43.6, W.z) + smoothstep(40.35, 40.3, W.z)')}` }),
    // Bilge water stands in the seams; the snow that fell through the hatch lies in the middle.
    floor: photo('plates', { size: 2.8, tint: 0x9ba3a6, metal: 0.55, extra: `${glsl.seams(2.4, 3)}
      { float a = texture2D(pNoise, W.xz * 0.043 + 0.2).r, b = texture2D(pNoise, W.xz * 0.19).r, c = texture2D(pNoise, W.xz * 0.9).r;
        float rust = smoothstep(0.45, 0.78, a * 0.55 + b * 0.35 + c * 0.15); albedo = mix(albedo, vec3(0.13, 0.066, 0.04) * (0.5 + c), rust * 0.7); rough = mix(rough, 0.85, rust); metal *= 1.0 - rust;
        float pool = smoothstep(0.57, 0.61, texture2D(pNoise, W.xz * 0.06 + 0.7).r * 0.75 + b * 0.25 + smoothstep(6.4, 8.0, abs(W.x)) * 0.1); albedo *= 1.0 - pool * 0.62; rough = mix(rough, 0.2, pool); metal *= 1.0 - pool; pLean *= 1.0 - pool * 0.85;
        vec2 edge = vec2(4.2, 5.2) - abs(W.xz - vec2(0.0, 27.0)); float lies = smoothstep(-0.1, 1.5, min(edge.x, edge.y) + (a - 0.5) * 3.0 + (b - 0.5) * 2.2 + (c - 0.5) * 2.0);
        albedo = mix(albedo, vec3(0.62, 0.69, 0.76) * (0.75 + c * 0.4), lies * 0.93); rough = mix(rough, 0.95, lies); metal *= 1.0 - lies; pLean *= 1.0 - lies * 0.7; pLean.xz += lies * (vec2(c, b) - 0.5) * 0.5; }${near}` }),
  };
  for (const [name, g] of Object.entries(parts)) stage.add(new Mesh(g, materials[name]!));
  const b = new RoomBatch(), rib = photo('paint', { ...paint, tint: 0x8b9996, extra: `${dado}${glsl.runs(1)}albedo *= 0.8;` });
  for (const dir of [-1, 1] as const) {
    const w = new Side(b, s, 'x', dir * 8, dir > 0 ? -1 : 1);
    // Web frames every two metres, thin where she walks and with deep knees under the deck.
    for (let z = 15; z < 40; z += 2) {
      w.box(rib, z, 3.9, 0.035, 5.8, 0.11).box(rib, z, 3.9, 0.2, 5.8, 0.025, 0.11);
      for (let k = 0; k < 6; k++) { const d = 0.14 + ((k + 1) / 6) ** 2 * 0.95; w.box(rib, z, 6.4 + k * 0.27, 0.035, 0.28, d).box(rib, z, 6.4 + k * 0.27, 0.2, 0.3, 0.03, d - 0.05); }
      w.box(rib, z, 1.09, 0.42, 0.18, 0.14); w.bolts(s.steel, [z - 0.07, 1.4, 0.135], [z - 0.07, 6, 0.135], 10);
      // Smaller frames between them.
      if (z < 39) w.box(rib, z + 1, 4.4, 0.02, 7, 0.07).box(rib, z + 1, 4.4, 0.09, 7, 0.014, 0.07);
    }
    for (const y of [2.62, 4.55, 6.3]) w.box(rib, 27, y, 26, 0.03, 0.1).box(rib, 27, y - 0.05, 26, 0.1, 0.02, 0.09);
    // Lashing rail with rings, chains and straps on it.
    w.rod(s.steel, [14.2, 1.95, 0.12], [39.8, 1.95, 0.12], 0.022, 8);
    for (let z = 14.5; z < 40; z += 1) w.box(s.steel, z, 1.95, 0.05, 0.12, 0.12);
    for (const [z, n] of dir < 0 ? [[17.4, 3], [23.4, 2], [35.4, 4]] as const : [[24.4, 3], [33.4, 2], [37.4, 3]] as const) for (let k = 0; k < n; k++) {
      const m = k % 2 ? s.yellow : s.steel; b.cable(m, w.at(z + k * 0.13, 1.96, 0.13), w.at(z + 0.45 + k * 0.16, 1.96, 0.13), k % 2 ? 0.02 : 0.014, 0.42 + k * 0.11);
    }
    // Pipes high up: ballast, fire main, and a heating line wrapped against the frost.
    b.pipe(s.red, [w.at(14.05, 5.3, 0.3), w.at(39.95, 5.3, 0.3)], 0.07); lagged(b, s, [w.at(14.05, 5.72, 0.34), w.at(39.95, 5.72, 0.34)], 0.13, 1.9);
    for (let z = 16; z < 40; z += 4) w.box(s.dark, z + 0.4, 5.45, 0.05, 0.75, 0.42).valve(z + 2, 5.3, 0.3, 0.12);
    tray(b, s, w.at(14.1, 6.95, 0.75), w.at(39.9, 6.95, 0.75), [1, 0, 0], [0, 1, 0], 0.45, 7);
  }
  // Deck beams; longitudinal girders carry the edge of the hatch.
  for (let z = 15; z < 40; z += 2) for (const [x0, x1] of z > 21.5 && z < 32.5 ? [[-7.9, -4.3], [4.3, 7.9]] as const : [[-7.9, 7.9]] as const) b.block(rib, [x0, 7.62, z - 0.02], [x1, 8, z + 0.02]).block(rib, [x0, 7.6, z - 0.11], [x1, 7.63, z + 0.11]);
  for (const x of [-4.2, 4.2]) b.block(rib, [x - 0.03, 7.4, 14], [x + 0.03, 8, 40]).block(rib, [x - 0.16, 7.37, 14], [x + 0.16, 7.41, 40]);
  for (const z of [21.8, 32.2]) b.block(rib, [-4.2, 7.4, z - 0.03], [4.2, 8, z + 0.03]).block(rib, [-4.2, 7.37, z - 0.16], [4.2, 7.41, z + 0.16]);
  for (const x of [-6.6, -5.4, -2.8, -1.4, 0, 1.4, 2.8, 5.4, 6.6]) for (const [z0, z1] of Math.abs(x) < 4 ? [[14, 21.7], [32.3, 40]] as const : [[14, 40]] as const) b.block(rib, [x - 0.015, 7.84, z0], [x + 0.015, 8, z1]);
  // Fixing points for cargo, let into the floor.
  for (const x of [-6.8, -4.2, -1.6, 1.6, 4.4, 6.8]) for (let z = 15.4; z < 40; z += 3) if (!(x < 0.5 && x > -2.5 && z > 35)) { b.rod(s.dark, [x, 0.99, z], [x, 1.012, z], 0.13, 14).rod(s.steel, [x, 1, z], [x, 1.02, z], 0.05, 8); b.box(s.steel, [0.18, 0.02, 0.03], [x, 1.022, z], z); }
  // The two ends: lettering, drain pipes, a manhole, the frame of the passage.
  const fore = new Side(b, s, 'z', 14, 1), aft = new Side(b, s, 'z', 40, -1);
  fore.sign('hold-fwd', 0, 5.2, 0.7).sign('swl', 4.6, 5.2, 0.42); aft.sign('hold', -4.6, 5.4, 0.8).sign('smoke', 2.5, 3.3, 0.42).sign('fr-40', 4.9, 5.4, 0.4).sign('clear', 0, 5, 0.42);
  for (const [w, us] of [[fore, [-7.2, -3.4, 3, 7]], [aft, [-7.2, -3, 3.2, 7]]] as const) for (const u of us) w.box(rib, u, 4.5, 0.16, 7, 0.1).box(rib, u, 4.5, 0.34, 7, 0.025, 0.1);
  for (const w of [fore, aft]) w.box(rib, 0, 6.2, 15.8, 0.05, 0.13).rod(s.steel, [-6, 1.1, 0.08], [-6, 7.9, 0.08], 0.06, 10).rod(s.lagging, [5.6, 1.1, 0.09], [5.6, 7.9, 0.09], 0.07, 10);
  fore.box(rib, -1.6, 2.6, 1.5, 1.9, 0.05).frame(s.steel, -1.6, 2.6, 1.2, 1.6, 0.1, 0.04, 0.05).ring(s.steel, -1.6, 2.6, 0.11, 0.16, 0.016); for (const y of [1.75, 3.45]) fore.bolts(s.steel, [-2.25, y, 0.05], [-0.95, y, 0.05], 9, 0.028);
  aft.box(rib, -1.68, 2.75, 0.3, 3.8, 0.1).box(rib, 1.68, 2.75, 0.3, 3.8, 0.1).box(rib, 0, 4.56, 3.66, 0.3, 0.1);
  aft.box(s.red, -4.1, 2.5, 0.62, 0.62, 0.12).sign('fire', -4.1, 2.52, 0.22, 0.125); aft.box(s.grey, 2.5, 2.35, 0.42, 0.6, 0.12).box(s.yellow, 2.5, 2.2, 0.1, 0.1, 0.03, 0.12).sign('lights', 2.5, 2.5, 0.045, 0.125, true);
  // The passage: ribs, pipes at the ceiling, a lamp.
  for (const z of [42, 43.2]) { b.block(rib, [-1.5, 1, z - 0.06], [-1.42, 4.4, z + 0.06]).block(rib, [1.42, 1, z - 0.06], [1.5, 4.4, z + 0.06]).block(rib, [-1.5, 4.3, z - 0.06], [1.5, 4.4, z + 0.06]); }
  for (const [x, r] of [[-1.38, 0.05], [-1.26, 0.035], [1.36, 0.06], [1.22, 0.03]] as const) b.rod(x < -1.3 ? s.red : s.steel, [x, 4.24, 41.25], [x, 4.24, 44], r, 8);
  // Lamps: one bulkhead lamp for each corner, one in the passage. The hatch gives the cold light.
  const lamp = (at: V3, out: V3, power: number) => caged(stage, b, s, at, out, 0xffd6a0, power * 1.6);
  lamp([-7.86, 5, 18], [1, 0, 0], 12); lamp([7.86, 5, 20], [-1, 0, 0], 12); lamp([-7.86, 5, 34], [1, 0, 0], 12); lamp([7.86, 5, 36], [-1, 0, 0], 12); lamp([0, 4.38, 42.6], [0, -1, 0], 4);
  for (const [x, z] of [[-7.7, 18], [7.7, 20], [-7.7, 34], [7.7, 36]] as const) b.box(rib, [0.3, 0.02, 0.4], [x, 5.2, z]);
  stage.lamp([0.5, 6.9, 27.5], 0x9cc4dc, 13, () => 1);
  const room = b.build(), light = hatchLight(stage); for (const o of light) o.position.copy(room.position).negate(); room.add(...light); return room;
}

/** Cold light and a few flakes that fall through the open hatch. */
function hatchLight(stage: Stage) {
  // The sun of the scene stands for the moon: its rays lean by 0.58 to +X and 0.86 to +Z for each metre down.
  const down = 7.6, dx = 0.58 * down, dz = 0.86 * down, points: number[] = [], uv: number[] = [], top = 8.6;
  for (let n = 0; n < 5; n++) {
    const x0 = -3.6 + n * 1.8; points.push(x0, top, 22.4, x0, top, 31.6, x0 + dx, top - down, 31.6 + dz, x0, top, 22.4, x0 + dx, top - down, 31.6 + dz, x0 + dx, top - down, 22.4 + dz); uv.push(0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  const beam = new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uNoise: { value: stage.noise }, uTime: { value: 0 }, uColor: { value: new Color(0x86b4d0) } },
    vertexShader: 'varying vec2 u; varying vec3 v; void main(){ u = uv; vec4 p = modelViewMatrix * vec4(position, 1.); v = p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec2 u; varying vec3 v; uniform sampler2D uNoise; uniform float uTime; uniform vec3 uColor; void main(){ float n = texture2D(uNoise, vec2(u.x * .9, u.y * .12 + uTime * .004)).r; float e = smoothstep(0., .22, u.x) * smoothstep(1., .78, u.x) * smoothstep(0., .5, u.y) * smoothstep(2., 7., length(v)); gl_FragColor = vec4(uColor * e * smoothstep(.3, .7, n) * .035, 1.); }',
  }));
  const count = 170, at = new Float32Array(count * 3), flakes = new BufferGeometry(); let seed = 5; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < count; n++) at.set([(random() - 0.5) * 7.6, 1 + random() * 8, 22.3 + random() * 9.4], n * 3);
  flakes.setAttribute('position', new BufferAttribute(at, 3));
  const snow = new Points(flakes, new PointsMaterial({ color: 0xb9ccd8, size: 0.07, map: glowTexture(), transparent: true, opacity: 0.8, depthWrite: false }));
  stage.each(({ time, seconds }) => {
    if (!snow.parent?.visible) return; // the room is out of sight
    (beam.material as ShaderMaterial).uniforms.uTime!.value = time;
    for (let n = 0; n < count; n++) { at[n * 3 + 1]! -= seconds * (0.5 + (n % 7) * 0.07); at[n * 3]! += Math.sin(time * 0.8 + n) * seconds * 0.14; if (at[n * 3 + 1]! < 1) at[n * 3 + 1] = 9; }
    flakes.attributes.position!.needsUpdate = true;
  });
  return [beam, snow];
}
