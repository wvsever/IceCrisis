import { BufferAttribute, BufferGeometry, Group, Matrix4, TorusGeometry, Vector3, type Material, type MeshStandardMaterial } from 'three';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { signs, type SignName, type Signs } from './ship-inside-signs';
import type { Look, Photo } from './photos';
import type { Stage } from './stage';

const FAR = 500;
/** One batch per room, drawn as a whole: a room is seen from the inside or not at all. */
export class RoomBatch extends Batch {
  constructor() { super(FAR * 4); }
  /** Moved far from zero, so that the middle of the ship does not cut the batch in two. */
  override put(material: Material, geometry: BufferGeometry, matrix = new Matrix4()): this { return super.put(material, geometry, new Matrix4().makeTranslation(FAR, 0, FAR).multiply(matrix)); }
  /** The steel around the room throws the shadows; its fittings only receive them. */
  override build(): Group { const g = super.build(); g.position.set(-FAR, 0, -FAR); g.traverse((m) => { m.castShadow = false; }); return g; }
}

/** The room's photographed materials with a little light of its own: what lamps throw back from wall to wall, which point lights leave out. */
export const inRoom = (stage: Stage, bounce: V3) => (name: Photo, look: Look = {}) => ready(stage.photo(name, { ...look, extra: `${look.extra ?? ''}glow += albedo * vec3(${bounce.map((n) => n.toFixed(3)).join()}) * (1.0 - 0.7 * metal);` }));
/** A photographed material fixed to a moving thing needs a matrix that the fragment shader does not know by itself. */
function ready(m: MeshStandardMaterial): MeshStandardMaterial {
  if (m.userData.ready) return m;
  const before = m.onBeforeCompile.bind(m); m.userData.ready = true;
  m.onBeforeCompile = (s, r) => { before(s, r); if (!s.fragmentShader.includes('uniform mat3 normalMatrix')) s.fragmentShader = s.fragmentShader.replace('#include <common>', 'uniform mat3 normalMatrix;\n#include <common>'); };
  return m;
}

/** GLSL for the walls of a room: `h` runs along the wall; what is near a corner gets less light; rust runs down. */
export const glsl = {
  corners: (lo: V3, hi: V3, reach = 1.6, least = 0.42) => `{ vec3 dd = min(W - vec3(${lo.map((n) => n.toFixed(2)).join()}), vec3(${hi.map((n) => n.toFixed(2)).join()}) - W) + step(0.5, aN) * 99.0; dd = 1.0 - (1.0 - smoothstep(-0.2, ${reach.toFixed(2)}, dd)) * ${(1 - least).toFixed(2)}; albedo *= dd.x * dd.y * dd.z; }`,
  runs: (amount: number, tint = 'vec3(0.17, 0.066, 0.028)') => `{ float h = aN.x > aN.z ? W.z : W.x; float r1 = texture2D(pNoise, vec2(h * 0.83, W.y * 0.035)).r, r2 = texture2D(pNoise, vec2(h, W.y * 0.3) * 0.17 + 0.4).r, r3 = texture2D(pNoise, vec2(h, W.y) * 0.6).r;
    float k = smoothstep(0.56, 0.78, r1 * 0.42 + r2 * 0.5 + r3 * 0.14) * ${amount.toFixed(2)}; albedo = mix(albedo, ${tint} * (0.5 + r3), k); rough = mix(rough, 0.9, k); metal *= 1.0 - k; }`,
  /** Welded seams between plates of the given size. */
  seams: (wide: number, high: number) => `{ float h = aN.x > aN.z ? W.z : W.x; vec2 s = vec2(${wide.toFixed(2)}, ${high.toFixed(2)}), q = aN.y > 0.6 ? W.xz : vec2(h, W.y), f = abs(fract(q / s) - 0.5) * s; vec2 e = s * 0.5 - f; float w = fwidth(q.x) + fwidth(q.y), l = min(e.x, e.y); shade *= 1.0 - 0.55 * (1.0 - smoothstep(0.006, 0.02 + w, l)); albedo *= 1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.14, l)) * grain; }`,
  /** Black and yellow stripes, scraped off by use, where `mask` is above zero. */
  stripes: (mask: string) => `{ float s = (W.x + W.y + W.z) * 1.9, w = fwidth(s) + 0.02, t = abs(fract(s) - 0.5) - 0.25, m = clamp(${mask}, 0.0, 1.0) * smoothstep(0.62, 0.5, texture2D(pNoise, (aN.y > 0.6 ? W.xz : W.xy) * 0.37).r);
    float worn = dot(albedo, vec3(0.33)); albedo = mix(albedo, mix(vec3(0.012), vec3(0.42, 0.27, 0.035), smoothstep(-w, w, t)) * (0.75 + 2.0 * min(worn, 0.2)), m * 0.92); rough = mix(rough, 0.62, m); metal *= 1.0 - m; }`,
};

/** Splits a room's steel: `name` gets the way a face looks and its middle. */
export function split(g: BufferGeometry, name: (n: Vector3, p: Vector3) => string): Record<string, BufferGeometry> {
  const at = g.attributes.position!, index = g.index!, lists: Record<string, number[]> = {}, [a, b, c] = [new Vector3(), new Vector3(), new Vector3()], n = new Vector3(), p = new Vector3();
  for (let k = 0; k < index.count; k += 3) {
    const i = [index.getX(k), index.getX(k + 1), index.getX(k + 2)] as const; a.fromBufferAttribute(at, i[0]); b.fromBufferAttribute(at, i[1]); c.fromBufferAttribute(at, i[2]);
    p.copy(a).add(b).add(c).divideScalar(3); n.copy(b).sub(a).cross(c.clone().sub(a)).normalize(); (lists[name(n, p)] ??= []).push(...i);
  }
  return Object.fromEntries(Object.entries(lists).map(([key, list]) => { const part = new BufferGeometry(); part.setAttribute('position', at); part.setAttribute('normal', g.attributes.normal!); part.setIndex(new BufferAttribute(new Uint32Array(list), 1)); return [key, part]; }));
}

export type Shared = ReturnType<typeof shared>;
/** Materials and lettering that all rooms use. `own`: for things that move. */
export function shared(stage: Stage, own = false, letters = signs()) {
  const photo = inRoom(stage, [0.09, 0.085, 0.08]), grime = 'albedo *= 0.7 + grain * 0.6; { float k = smoothstep(0.6, 0.75, texture2D(pNoise, P.zy * 0.31 + P.xx * 0.31).r); albedo = mix(albedo, vec3(0.12, 0.05, 0.022), k * 0.55); rough = mix(rough, 0.9, k); }';
  return {
    signs: letters,
    steel: photo('plates', { size: 1.4, tint: 0x8d9496, paint: 1, round: true, own, metal: 0.7 }),
    dark: photo('paint', { size: 1, tint: 0x2c3133, paint: 1, round: true, own }),
    grey: photo('paint', { size: 1.2, tint: 0x98a09a, paint: 1, round: true, own, extra: 'albedo *= 0.75 + grain * 0.5;' }),
    lagging: photo('snow-crust', { size: 0.9, tint: 0xc0b8a4, paint: 1, round: true, own, relief: 0.5, rough: 1.1, metal: 0, extra: 'albedo *= 0.55 + grain * 0.8;' }),
    red: photo('paint', { size: 0.8, tint: 0x96301f, paint: 1, round: true, own }),
    yellow: photo('paint', { size: 0.8, tint: 0xa8811f, paint: 1, round: true, own, extra: grime }),
    rubber: photo('paint', { size: 0.7, tint: 0x111314, paint: 1, round: true, own, rough: 1.5, metal: 0, relief: 0.3 }),
    bulbs: stage.bulbs,
  };
}

/** A wall to fix things on. `u` runs along it (Z on walls that look along X, X on the others), then the height, then how far it sticks out. */
export class Side {
  private readonly out: V3;
  constructor(readonly b: Batch, private readonly m: Shared, private readonly axis: 'x' | 'z', private readonly where: number, private readonly dir: 1 | -1) { this.out = axis === 'x' ? [dir, 0, 0] : [0, 0, dir]; }
  at(u: number, y: number, o = 0): V3 { const w = this.where + o * this.dir; return this.axis === 'x' ? [w, y, u] : [u, y, w]; }
  private get turn() { return this.axis === 'x' ? this.dir * Math.PI / 2 : this.dir > 0 ? 0 : Math.PI; }
  /** Wide, high, deep; the middle of its back at (u, y), `from` metres off the wall. */
  box(m: Material, u: number, y: number, w: number, h: number, d: number, from = 0): this { this.b.box(m, this.axis === 'x' ? [d, h, w] : [w, h, d], this.at(u, y, from + d / 2)); return this; }
  rod(m: Material, a: V3, b: V3, r: number, sides = 8, rTo = r): this { this.b.rod(m, this.at(...a), this.at(...b), r, sides, rTo); return this; }
  pipe(m: Material, points: V3[], r: number, bend?: number, sides = 10): this { this.b.pipe(m, points.map((p) => this.at(...p)), r, bend, sides); return this; }
  bolts(m: Material, a: V3, b: V3, n: number, r = 0.018): this { this.b.bolts(m, this.at(...a), this.at(...b), n, this.out, r); return this; }
  frame(m: Material, u: number, y: number, w: number, h: number, t: number, d: number, from = 0): this { for (const s of [-1, 1]) this.box(m, u, y + s * (h - t) / 2, w, t, d, from).box(m, u + s * (w - t) / 2, y, t, h - 2 * t, d, from); return this; }
  sign(name: SignName, u: number, y: number, high: number, o = 0.004, lit = false): this { const { signs: s } = this.m; this.b.put(lit ? s.lit : s.print, s.quad(name, high), new Matrix4().makeRotationY(this.turn).setPosition(...this.at(u, y, o))); return this; }
  ring(m: Material, u: number, y: number, o: number, r: number, thick: number, around = 18): this { this.b.put(m, new TorusGeometry(r, thick, 6, around), new Matrix4().makeRotationY(this.turn).setPosition(...this.at(u, y, o))); return this; }
  dial(name: SignName, u: number, y: number, r = 0.1, o = 0): this { return this.rod(this.m.dark, [u, y, o], [u, y, o + 0.05], r * 1.08, 16).sign(name, u, y, r * 2, o + 0.053); }
  /** A valve: body, flanges on the pipe, stem and handwheel. */
  valve(u: number, y: number, o: number, r = 0.13, upright = false, wheel = this.m.red): this {
    const { steel } = this.m, d = r * 0.9, a: V3 = upright ? [u, y - d, o] : [u - d, y, o], b: V3 = upright ? [u, y + d, o] : [u + d, y, o], mid = (k: number): V3 => upright ? [u, y + k, o] : [u + k, y, o];
    this.rod(steel, a, b, r * 0.62, 10).rod(steel, a, mid(-d * 0.75), r * 0.85, 12).rod(steel, b, mid(d * 0.75), r * 0.85, 12).rod(steel, [u, y, o], [u, y, o + 0.1], r * 0.28, 8).ring(wheel, u, y, o + 0.09, r, r * 0.11);
    for (const t of [0.4, 2.5, 4.6]) this.rod(wheel, [u, y, o + 0.09], [u + Math.cos(t) * r, y + Math.sin(t) * r, o + 0.09], r * 0.08, 5); return this;
  }
  /** A locker: body, door leaf, hinges and handle. It stands out 13 cm. */
  cabinet(m: Material, u: number, low: number, w: number, h: number, doors = 1): this {
    this.box(m, u, low + h / 2, w, h, 0.1).box(this.m.dark, u, low + 0.03, w * 0.98, 0.06, 0.11);
    for (let n = 0; n < doors; n++) { const dw = w / doors, c = u - w / 2 + dw * (n + 0.5); this.box(m, c, low + h / 2 + 0.03, dw - 0.03, h - 0.1, 0.022, 0.1).box(this.m.steel, c + dw * 0.36, low + h * 0.52, 0.03, 0.16, 0.03, 0.12); for (const k of [0.15, 0.85]) this.rod(this.m.steel, [c - dw / 2 + 0.03, low + h * k - 0.05, 0.12], [c - dw / 2 + 0.03, low + h * k + 0.05, 0.12], 0.012, 6); }
    return this;
  }
}

/** Dense insulation around a pipe, held by bands. Straight pieces with bends. */
export function lagged(b: Batch, s: Shared, points: V3[], r: number, every = 1.1) {
  b.pipe(s.lagging, points, r, r * 2.2, 14);
  for (let n = 0; n + 1 < points.length; n++) { const p = new Vector3(...points[n]!), d = new Vector3(...points[n + 1]!).sub(p), l = d.length(); d.normalize(); for (let k = r * 2.6; k < l - r * 2.4; k += every) b.rod(s.steel, p.clone().addScaledVector(d, k).toArray(), p.clone().addScaledVector(d, k + 0.045).toArray(), r * 1.025, 14); }
}

/** A cable tray along an axis: rails, rungs and a bunch of cables. `across` and `open` are unit directions; the cables lie on the open side. */
export function tray(b: Batch, s: Shared, from: V3, to: V3, across: V3, open: V3, wide = 0.4, cables = 6) {
  const a = new Vector3(...from), d = new Vector3(...to).sub(a), l = d.length(), side = new Vector3(...across), up = new Vector3(...open); d.normalize();
  const at = (k: number, w: number, o: number): V3 => a.clone().addScaledVector(d, k).addScaledVector(side, w).addScaledVector(up, o).toArray();
  const slab = (m: Material, k: number, w: number, o: number, long: number, broad: number, thick: number) => b.box(m, [0, 1, 2].map((n) => Math.abs(d.getComponent(n)) * long + Math.abs(side.getComponent(n)) * broad + Math.abs(up.getComponent(n)) * thick) as V3, at(k, w, o));
  for (const w of [-1, 1]) slab(s.steel, l / 2, w * wide / 2, 0.03, l, 0.012, 0.06);
  for (let k = 0.15; k < l; k += 0.4) slab(s.steel, k, 0, 0.008, 0.035, wide, 0.012);
  for (let n = 0; n < cables; n++) { const r = 0.014 + ((n * 7) % 4) * 0.005, w = (n + 0.5) / cables * (wide - 0.06) - wide / 2 + 0.03; b.rod(n % 4 === 1 ? s.grey : s.rubber, at(0, w, 0.016 + r), at(l, w + Math.sin(n * 5) * 0.012, 0.016 + r), r, 6); }
}

/** A ship's bulkhead lamp in its cage. It hangs from `at` along `out`; the light sits a little further. */
export function caged(stage: Stage, b: Batch, s: Shared, at: V3, out: V3, color: number, power: number) {
  const p = new Vector3(...at), o = new Vector3(...out), [side, up] = Math.abs(o.y) > 0.5 ? [new Vector3(1, 0, 0), new Vector3(0, 0, 1)] : [new Vector3(o.z, 0, -o.x), new Vector3(0, 1, 0)];
  const q = (k: number, w = 0, h = 0): V3 => p.clone().addScaledVector(o, k).addScaledVector(side, w).addScaledVector(up, h).toArray();
  b.rod(s.grey, q(0), q(0.05), 0.15, 14).rod(s.dark, q(0.05), q(0.07), 0.13, 14).rod(s.bulbs, q(0.07), q(0.15), 0.085, 12, 0.055);
  for (let n = 0; n < 8; n++) { const a = n * Math.PI / 4, c = Math.cos(a), e = Math.sin(a); b.rod(s.steel, q(0.05, c * 0.125, e * 0.125), q(0.14, c * 0.11, e * 0.11), 0.007, 5).rod(s.steel, q(0.14, c * 0.11, e * 0.11), q(0.19, c * 0.03, e * 0.03), 0.007, 5); const f = a + Math.PI / 4; b.rod(s.steel, q(0.12, c * 0.117, e * 0.117), q(0.12, Math.cos(f) * 0.117, Math.sin(f) * 0.117), 0.006, 5); }
  stage.lamp(p.addScaledVector(o, 1.3), color, power);
}
/** A long lamp with two tubes under a ceiling, turned along X or Z. */
export function tubes(stage: Stage, b: Batch, s: Shared, at: V3, along: 'x' | 'z', color: number, power: number, long = 1.3) {
  const [x, y, z] = at, size = (l: number, h: number, w: number): V3 => along === 'x' ? [l, h, w] : [w, h, l], off = (l: number, h: number, w: number): V3 => along === 'x' ? [x + l, y + h, z + w] : [x + w, y + h, z + l];
  b.box(s.grey, size(long, 0.07, 0.24), off(0, -0.035, 0)); for (const e of [-1, 1]) b.box(s.dark, size(0.05, 0.12, 0.26), off(e * long / 2, -0.06, 0));
  for (const w of [-0.06, 0.06]) b.rod(s.bulbs, off(-long / 2, -0.095, w), off(long / 2, -0.095, w), 0.018, 8);
  for (let k = -0.4; k <= 0.41; k += 0.2) b.box(s.steel, size(0.01, 0.012, 0.24), off(k * long, -0.13, 0));
  stage.lamp([x, y - 0.75, z], color, power);
}
export type { Signs };
