import { BoxGeometry, BufferAttribute, BufferGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, Path, Shape, TorusGeometry, Vector2, Vector3, type Material, type MeshStandardMaterial } from 'three';
import type { V3 } from '../sim/solid';
import type { PropName } from './assets';
import { Batch } from './kit';
import type { Extra } from './photos';
import { swarm, type RoomLight } from './ship-inside-light';
import type { SignName, Signs } from './ship-inside-signs';
import { blend, edge, less, lightOf, onFace, worn } from './ship-inside-tsl';
import { Solid, named } from './solid';
import type { Stage } from './stage';
import { clamp, If, max, mix, smoothstep, step, vec2, vec3 } from './tsl';

/** How much brighter the lamps are for her than for the rooms: fur drinks more light than painted steel. */
const HERS = 4;

const FAR = 500, boxes = new Map<string, BufferGeometry>();
/** A box with broken edges, as every real one has: they catch the light, and their paint is worn off (`uv.x` is 1 there). */
export function chamfered(w: number, h: number, d: number): BufferGeometry {
  const key = `${w.toFixed(4)},${h.toFixed(4)},${d.toFixed(4)}`, old = boxes.get(key); if (old) return old;
  const c = Math.min(0.014, Math.min(w, h, d) * 0.22), half = [w / 2, h / 2, d / 2], p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  // Point of the face that looks along `axis`, at the corner with the given signs.
  const point = (axis: number, s: number[], edge: number) => { for (let a = 0; a < 3; a++) { p.push(s[a]! * (half[a]! - (a === axis ? 0 : c))); n.push(a === axis ? s[a]! : 0); } uv.push(edge, 0); return p.length / 3 - 1; };
  const face = (list: number[]) => { // turned so that it looks outward
    const at = (i: number) => new Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), a = at(list[0]!), o = at(list[1]!).sub(a).cross(at(list[2]!).sub(a)).dot(a.add(at(list[2]!))); if (o < 0) list.reverse();
    for (let k = 1; k + 1 < list.length; k++) idx.push(list[0]!, list[k]!, list[k + 1]!);
  };
  for (let axis = 0; axis < 3; axis++) { const [u, v] = [(axis + 1) % 3, (axis + 2) % 3]; for (const s of [-1, 1]) face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const q = [0, 0, 0]; q[axis] = s; q[u] = a!; q[v] = b!; return point(axis, q, 0); })); 
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const q = (s: number) => { const r = [0, 0, 0]; r[u] = a; r[v] = b; r[axis] = s; return r; }; face([point(u, q(-1), 1), point(u, q(1), 1), point(v, q(1), 1), point(v, q(-1), 1)]); } }
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const e of [-1, 1]) face([0, 1, 2].map((k) => point(k, [a, b, e], 1)));
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.userData.edged = true;
  boxes.set(key, g); return g;
}

/** One batch per room, drawn as a whole. Boxes get broken edges; what has no picture of its own gets no worn edges by accident. */
export class RoomBatch extends Batch {
  private readonly far: number;
  constructor(moving = false) { super(FAR * 4); this.far = moving ? 0 : FAR; }
  /** Moved far from zero, so that the middle of the ship does not cut the batch in two. */
  override put(material: Material, geometry: BufferGeometry, matrix = new Matrix4()): this {
    const { map, emissiveMap } = material as MeshStandardMaterial; let g = geometry;
    if (!map && !emissiveMap && !g.userData.edged) { g = geometry.clone(); g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes.position!.count * 2), 2)); }
    return super.put(material, g, new Matrix4().makeTranslation(this.far, 0, this.far).multiply(matrix));
  }
  override box(material: Material, size: V3, at: V3, turn = 0): this { const m = material as MeshStandardMaterial, w = size.map((s) => Math.max(1e-4, Math.abs(s))) as V3; return this.put(material, m.map || m.emissiveMap ? new BoxGeometry(...w) : chamfered(...w), new Matrix4().makeRotationY(turn).setPosition(...at)); }
  override beam(material: Material, from: V3, to: V3, wide: number, high = wide): this { const a = new Vector3(...from), d = new Vector3(...to).sub(a), l = d.length(), m = new Matrix4().lookAt(new Vector3(), d, Math.abs(d.y) > l * 0.99 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)); return this.put(material, chamfered(wide, high, l), m.setPosition(a.addScaledVector(d, 0.5))); }
  /** A flat plate cut to an outline, with holes: outline in the plane of `u` and `v`, `thick` along their cross product. */
  cut(material: Material, outline: [number, number][], thick: number, at: V3, u: V3, v: V3, holes: [number, number, number, number?][] = []): this {
    const s = new Shape(outline.map((p) => new Vector2(...p)));
    for (const [x, y, r, tall = r] of holes) { const h = new Path(); h.absellipse(x, y, r, tall, 0, Math.PI * 2, true); s.holes.push(h); }
    const U = new Vector3(...u), V = new Vector3(...v); return this.put(material, new ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 10 }), new Matrix4().makeBasis(U, V, new Vector3().crossVectors(U, V)).setPosition(...at));
  }
  /** The steel around the room throws the shadows; its fittings only receive them. */
  override build(): Group { const g = super.build(); g.position.set(-this.far, 0, -this.far); g.traverse((m) => { m.castShadow = false; }); return g; }
}

/** Paint on small things: worn through at the edges, dusty on top, a chip here and there. */
const WORN: Extra = (p) => {
  const { albedo, rough, metal, shade, tint, P, Q } = p, c = onFace(p), a = worn(c.mul(1.3).add(P.yx.mul(0.2))).toVar(), b = worn(c.mul(7.3).add(0.3)).toVar(), bare = step(0.55, b).toVar(), light = lightOf(p).toVar();
  const chip = max(edge.mul(smoothstep(0.4, 0.5, a.mul(0.6).add(b.mul(0.4)))), smoothstep(0.7, 0.73, a.mul(0.5).add(b.mul(0.5)))).toVar();
  albedo.assign(tint.mul(mix(1, clamp(light, 0.5, 1.4), 0.35)).mul(a.mul(0.5).add(0.72))); metal.mulAssign(0.3); p.lean.mulAssign(0.35); shade.assign(mix(1, shade, 0.5)); rough.assign(b.sub(0.5).mul(0.25).add(a.sub(0.5).mul(0.2)).add(0.36));
  blend(albedo, mix(vec3(0.1, 0.04, 0.02), vec3(0.2, 0.19, 0.18), bare), chip.mul(0.9)); blend(rough, 0.6, chip); blend(metal, 0.6, chip.mul(bare));
  If(Q.y.greaterThan(0.6), () => { blend(albedo, vec3(0.16, 0.14, 0.11), smoothstep(0.3, 0.7, a).mul(0.3)); rough.addAssign(0.2); });
};
const STEEL: Extra = ({ albedo, rough, metal, grain, P }) => { albedo.mulAssign(grain.mul(0.5).add(0.75)); const r = smoothstep(0.62, 0.74, worn(P.xz.add(P.yy).mul(0.9)).mul(0.6).add(grain.mul(0.4))).toVar(); blend(albedo, vec3(0.12, 0.05, 0.025), r.mul(0.8)); less(metal, r); blend(rough, 0.9, r); };
const TIN: Extra = ({ albedo, rough, metal, lean, tint, grain, P }) => { metal.assign(0.85); rough.assign(grain.mul(0.25).add(0.34)); const b = worn(P.xz.mul(1.1).add(P.yy.mul(0.9))).toVar(); albedo.assign(tint.mul(b.mul(0.5).add(0.6))); lean.addAssign(vec3(b, worn(P.zy.mul(1.3)), worn(P.xy.mul(1.2))).sub(0.5).mul(0.35)); };
const LAGGING: Extra = ({ albedo, tint, grain, P }) => { albedo.assign(tint.mul(grain.mul(0.6).add(0.6)).mul(mix(vec3(1), vec3(0.45, 0.32, 0.2), smoothstep(0.58, 0.72, worn(P.xz.mul(0.9).add(P.yy.mul(0.7))))))); };
const WOOD: Extra = (p) => {
  const { albedo, rough, metal, shade, tint } = p, c = onFace(p), a = worn(c.yx.mul(vec2(5, 0.35))), b = worn(c.yx.mul(vec2(17, 0.7)).add(0.3)), d = worn(c.mul(1.7)).toVar();
  albedo.assign(tint.mul(smoothstep(0.25, 0.75, a.mul(0.6).add(b.mul(0.4))).mul(0.9).add(0.35)).mul(d.mul(0.3).add(0.8))); blend(albedo, albedo.mul(1.6).add(0.02), edge.mul(0.6)); rough.assign(d.mul(0.25).add(0.3)); metal.assign(0); shade.assign(1);
};
const LEATHER: Extra = ({ albedo, rough, tint, P }) => { const b = worn(P.xz.mul(2.1).add(P.yy)).toVar(); albedo.assign(tint.mul(b.mul(0.8).add(edge.mul(1.4)).add(0.6))); rough.assign(b.mul(0.25).add(0.38)); };

/** Splits a room's steel: `name` gets the way a face looks and its middle. */
export function split(g: BufferGeometry, name: (n: Vector3, p: Vector3) => string): Record<string, BufferGeometry> {
  const at = g.attributes.position!, index = g.index!, lists: Record<string, number[]> = {}, [a, b, c] = [new Vector3(), new Vector3(), new Vector3()], n = new Vector3(), p = new Vector3();
  for (let k = 0; k < index.count; k += 3) {
    const i = [index.getX(k), index.getX(k + 1), index.getX(k + 2)] as const; a.fromBufferAttribute(at, i[0]); b.fromBufferAttribute(at, i[1]); c.fromBufferAttribute(at, i[2]);
    p.copy(a).add(b).add(c).divideScalar(3); n.copy(b).sub(a).cross(c.clone().sub(a)).normalize(); (lists[name(n, p)] ??= []).push(...i);
  }
  const none = new BufferAttribute(new Float32Array(at.count * 2), 2);
  return Object.fromEntries(Object.entries(lists).map(([key, list]) => { const part = new BufferGeometry(); part.setAttribute('position', at); part.setAttribute('normal', g.attributes.normal!); part.setAttribute('uv', none); part.setIndex(new BufferAttribute(new Uint32Array(list), 1)); return [key, part]; }));
}

export type Shared = ReturnType<typeof shared>;
/** Materials and lettering for the things of one room. `own`: for things that move. */
export function shared(stage: Stage, room: RoomLight, letters: Signs, own = false) {
  const paint = (tint: number, size = 1) => room.photo('paint', { size, tint, paint: 1, round: true, own, extra: WORN }), plain = (color: number, roughness: number, metalness = 0, emissive = 0) => room.dress(new Solid({ color, roughness, metalness, emissive }));
  const inked = (m: Solid) => room.dress(m.clone());
  return named(room.name, {
    stage, room, live: [] as { m: Matrix4; turn: number; shake: number }[],
    signs: { quad: letters.quad, print: inked(letters.print), lit: letters.lit },
    paint,
    steel: room.photo('plates', { size: 1.1, tint: 0xa3a7a8, paint: 0.8, round: true, own, metal: 0.85, rough: 0.85, extra: STEEL }),
    dark: paint(0x24292b), grey: paint(0x8a938e), white: paint(0xb9bcb2), red: paint(0x8e2417, 0.8), yellow: paint(0xa87a14, 0.8), blue: paint(0x25445c), green: paint(0x3f5a4c), orange: paint(0xa84a14),
    /** Sheet metal around insulation: dull, dented, taped. */
    tin: room.photo('panel', { size: 0.9, tint: 0xb4b7b6, paint: 1, round: true, own, metal: 1.6, rough: 0.8, relief: 1.2, extra: TIN }),
    lagging: room.photo('snow-crust', { size: 0.6, tint: 0xa79f8a, paint: 1, round: true, own, relief: 0.35, rough: 1.1, metal: 0, extra: LAGGING }),
    rubber: plain(0x0d0e0f, 0.72), chrome: plain(0xa9aeb0, 0.14, 1), brass: plain(0x9a7433, 0.32, 0.9), copper: plain(0x9a5433, 0.3, 0.9), wood: room.photo('paint', { size: 1, tint: 0x553620, paint: 1, own, metal: 0, relief: 0, extra: WOOD }), black: plain(0x070809, 0.34), leather: room.photo('snow-crust', { size: 0.35, tint: 0x1a1614, paint: 1, round: true, own, metal: 0, relief: 0.25, extra: LEATHER }), cloth: plain(0x4a1d14, 0.95), navy: plain(0x141d2b, 0.95), glass: plain(0x0a1114, 0.06), paper: plain(0xb8b29c, 0.9),
    /** Oil behind glass with a lamp at its back. */
    amber: plain(0x3a1c04, 0.1, 0, 0x8a3c08),
    bulbs: stage.bulbs,
  });
}

/** A wall to fix things on. `u` runs along it (Z on walls that look along X, X on the others), then the height, then how far it sticks out. */
export class Side {
  private readonly out: V3;
  constructor(readonly b: RoomBatch, private readonly m: Shared, private readonly axis: 'x' | 'z', private readonly where: number, private readonly dir: 1 | -1) { this.out = axis === 'x' ? [dir, 0, 0] : [0, 0, dir]; }
  at(u: number, y: number, o = 0): V3 { const w = this.where + o * this.dir; return this.axis === 'x' ? [w, y, u] : [u, y, w]; }
  get turn() { return this.axis === 'x' ? this.dir * Math.PI / 2 : this.dir > 0 ? 0 : Math.PI; }
  matrix(u: number, y: number, o = 0) { return new Matrix4().makeRotationY(this.turn).setPosition(...this.at(u, y, o)); }
  /** Wide, high, deep; the middle of its back at (u, y), `from` metres off the wall. */
  box(m: Material, u: number, y: number, w: number, h: number, d: number, from = 0): this { this.b.box(m, this.axis === 'x' ? [d, h, w] : [w, h, d], this.at(u, y, from + d / 2)); return this; }
  rod(m: Material, a: V3, b: V3, r: number, sides = 8, rTo = r): this { this.b.rod(m, this.at(...a), this.at(...b), r, r > 0.04 ? Math.max(sides, 14) : sides, rTo); return this; }
  pipe(m: Material, points: V3[], r: number, bend?: number, sides = 14): this { this.b.pipe(m, points.map((p) => this.at(...p)), r, bend, sides); return this; }
  cable(m: Material, a: V3, b: V3, r = 0.01, sag = 0.1): this { this.b.cable(m, this.at(...a), this.at(...b), r, sag, 6); return this; }
  bolts(m: Material, a: V3, b: V3, n: number, r = 0.018): this { this.b.bolts(m, this.at(...a), this.at(...b), n, this.out, r); return this; }
  frame(m: Material, u: number, y: number, w: number, h: number, t: number, d: number, from = 0): this { for (const s of [-1, 1]) this.box(m, u, y + s * (h - t) / 2, w, t, d, from).box(m, u + s * (w - t) / 2, y, t, h - 2 * t, d, from); return this; }
  sign(name: SignName, u: number, y: number, high: number, o = 0.004, lit = false): this { const { signs: s } = this.m; this.b.put(lit ? s.lit : s.print, s.quad(name, high), this.matrix(u, y, o)); return this; }
  ring(m: Material, u: number, y: number, o: number, r: number, thick: number, around = 22): this { this.b.put(m, new TorusGeometry(r, thick, 8, around), this.matrix(u, y, o)); return this; }
  /** A gauge whose needle trembles while the ship runs. */
  dial(name: SignName, u: number, y: number, r = 0.1, o = 0): this {
    const k = Math.abs(Math.sin(u * 12.9 + y * 78.2)); this.m.live.push({ m: this.matrix(u, y, o + 0.058).scale(new Vector3(r, r, r)), turn: name === 'rudder' ? 0.5 : name === 'knots' ? 0.04 : 0.3 + k * 0.4, shake: name === 'bar' || name === 'temp' ? 0.03 : 0.012 });
    return this.rod(this.m.dark, [u, y, o], [u, y, o + 0.05], r * 1.08, 22).ring(this.m.brass, u, y, o + 0.05, r * 1.03, r * 0.07).sign(name, u, y, r * 2, o + 0.053);
  }
  /** A valve: body, flanges on the pipe, stem and handwheel. */
  valve(u: number, y: number, o: number, r = 0.13, upright = false, wheel: Material = this.m.red): this {
    const { steel, dark } = this.m, d = r * 0.9, a: V3 = upright ? [u, y - d, o] : [u - d, y, o], b: V3 = upright ? [u, y + d, o] : [u + d, y, o], mid = (k: number): V3 => upright ? [u, y + k, o] : [u + k, y, o];
    this.rod(dark, a, b, r * 0.62, 12).rod(steel, a, mid(-d * 0.75), r * 0.85, 14).rod(steel, b, mid(d * 0.75), r * 0.85, 14).rod(steel, [u, y, o], [u, y, o + 0.1], r * 0.28, 8).ring(wheel, u, y, o + 0.09, r, r * 0.11);
    for (const t of [0.4, 2.5, 4.6]) this.rod(wheel, [u, y, o + 0.09], [u + Math.cos(t) * r, y + Math.sin(t) * r, o + 0.09], r * 0.08, 5); return this;
  }
  /** A locker: body, door leaf with a pressed rim, hinges, handle and louvres. It stands out 13 cm. */
  cabinet(m: Material, u: number, low: number, w: number, h: number, doors = 1): this {
    this.box(m, u, low + h / 2, w, h, 0.1).box(this.m.dark, u, low + 0.03, w * 0.98, 0.06, 0.11);
    for (let n = 0; n < doors; n++) { const dw = w / doors, c = u - w / 2 + dw * (n + 0.5); this.box(m, c, low + h / 2 + 0.03, dw - 0.03, h - 0.1, 0.018, 0.1).box(this.m.steel, c + dw * 0.36, low + h * 0.52, 0.03, 0.16, 0.03, 0.118); for (const k of [0.15, 0.85]) this.rod(this.m.steel, [c - dw / 2 + 0.03, low + h * k - 0.05, 0.12], [c - dw / 2 + 0.03, low + h * k + 0.05, 0.12], 0.012, 6); for (let k = 0; k < 5; k++) this.box(this.m.dark, c, low + 0.14 + k * 0.035, dw * 0.5, 0.012, 0.01, 0.116); }
    return this;
  }
  /** A cable gland: a stub through the wall with its nut, and the cable that comes out of it. */
  gland(u: number, y: number, r = 0.022, down = 0.5, o = 0.05): this { return this.rod(this.m.brass, [u, y, 0], [u, y, 0.03], r * 1.7, 6).rod(this.m.steel, [u, y, 0.03], [u, y, 0.045], r * 1.3, 8).pipe(this.m.rubber, [[u, y, 0.03], [u, y, o], [u, y - down, o]], r * 0.7, 0.03, 8); }
}

/** Dense insulation around a pipe, clad with sheet metal in lengths or wrapped in cloth, held by bands. */
export function lagged(b: RoomBatch, s: Shared, points: V3[], r: number, every = 1.1, cloth = false) {
  b.pipe(cloth ? s.lagging : s.tin, points, r, r * 2.2, 22);
  for (let k = 0; k + 1 < points.length; k++) { const p = new Vector3(...points[k]!), d = new Vector3(...points[k + 1]!).sub(p), l = d.length(); d.normalize(); for (let j = r * 2.6; j < l - r * 2.4; j += every) { const ring = (from: number, to: number, w: number, m: Material) => b.rod(m, p.clone().addScaledVector(d, from).toArray(), p.clone().addScaledVector(d, to).toArray(), r * w, 22); ring(j, j + 0.03, 1.03, s.steel); if (!cloth) ring(j + 0.03, j + 0.1, 1.012, s.tin); else ring(j - 0.05, j, 1.02, s.lagging); } }
}

/** A cable tray along an axis: rails, rungs and a bunch of cables. `across` and `open` are unit directions; the cables lie on the open side. */
export function tray(b: RoomBatch, s: Shared, from: V3, to: V3, across: V3, open: V3, wide = 0.4, cables = 6) {
  const a = new Vector3(...from), d = new Vector3(...to).sub(a), l = d.length(), side = new Vector3(...across), up = new Vector3(...open); d.normalize();
  const at = (k: number, w: number, o: number): V3 => a.clone().addScaledVector(d, k).addScaledVector(side, w).addScaledVector(up, o).toArray();
  const slab = (m: Material, k: number, w: number, o: number, long: number, broad: number, thick: number) => b.box(m, [0, 1, 2].map((n) => Math.abs(d.getComponent(n)) * long + Math.abs(side.getComponent(n)) * broad + Math.abs(up.getComponent(n)) * thick) as V3, at(k, w, o));
  for (const w of [-1, 1]) slab(s.steel, l / 2, w * wide / 2, 0.03, l, 0.012, 0.06);
  for (let k = 0.15; k < l; k += 0.4) slab(s.steel, k, 0, 0.008, 0.035, wide, 0.012);
  // Two layers of cables that wander a little and are tied down in bunches.
  for (let n = 0; n < cables * 2; n++) { const r = 0.011 + ((n * 7) % 5) * 0.0035, w = ((n * 0.618) % 1) * (wide - 0.07) - wide / 2 + 0.035, high = 0.014 + r + (n >= cables ? 0.028 : 0), m = n % 5 === 1 ? s.grey : n % 7 === 3 ? s.blue : s.rubber; let last = at(0, w, high); for (let k = 1; k * 1.6 < l + 1.6; k++) { const to = Math.min(l, k * 1.6), next = at(to, w + Math.sin(n * 5 + k * 2.1) * 0.02, high + Math.sin(n * 3 + k) * 0.004); b.rod(m, last, next, r, 6); last = next; if (to === l) break; } }
  for (let k = 0.8; k < l; k += 1.6) slab(s.black, k, 0, 0.045, 0.014, wide * 0.9, 0.05);
}

/** A bulkhead lamp in its cage. It hangs from `at` along `out`. `power` is for the room's steel, `hers` for the light that falls on her, from a place further away. */
export function caged(s: Shared, b: RoomBatch, at: V3, out: V3, color: number, power: number, hers = 3, on?: () => number, bulb: Material = s.bulbs) {
  const p = new Vector3(...at), o = new Vector3(...out), [side, up] = Math.abs(o.y) > 0.5 ? [new Vector3(1, 0, 0), new Vector3(0, 0, 1)] : [new Vector3(o.z, 0, -o.x), new Vector3(0, 1, 0)];
  const q = (k: number, w = 0, h = 0): V3 => p.clone().addScaledVector(o, k).addScaledVector(side, w).addScaledVector(up, h).toArray();
  b.rod(s.grey, q(0), q(0.05), 0.15, 20).rod(s.dark, q(0.05), q(0.07), 0.13, 20).rod(bulb, q(0.07), q(0.15), 0.085, 16, 0.055); for (const a of [0.8, 2.36, 3.93, 5.5]) b.rod(s.steel, q(0.05, Math.cos(a) * 0.135, Math.sin(a) * 0.135), q(0.062, Math.cos(a) * 0.135, Math.sin(a) * 0.135), 0.012, 6);
  for (let n = 0; n < 8; n++) { const a = n * Math.PI / 4, c = Math.cos(a), e = Math.sin(a); b.rod(s.steel, q(0.05, c * 0.125, e * 0.125), q(0.14, c * 0.11, e * 0.11), 0.007, 5).rod(s.steel, q(0.14, c * 0.11, e * 0.11), q(0.19, c * 0.03, e * 0.03), 0.007, 5); const f = a + Math.PI / 4; b.rod(s.steel, q(0.12, c * 0.117, e * 0.117), q(0.12, Math.cos(f) * 0.117, Math.sin(f) * 0.117), 0.006, 5); }
  // The cable to it, clipped to the wall.
  if (Math.abs(o.y) < 0.5) b.pipe(s.rubber, [q(0.03, 0, 0.13), q(0.03, 0, 0.45), q(0.03, 0.6, 0.45)], 0.013, 0.05, 6);
  s.room.lamp(q(0.3), color, power, on); if (hers > 0) s.stage.lamp(q(1.1), color, hers * HERS, on);
}
/** A long lamp with two tubes under a ceiling, turned along X or Z. */
export function tubes(s: Shared, b: RoomBatch, at: V3, along: 'x' | 'z', color: number, power: number, hers = 3, long = 1.3, on?: () => number) {
  const [x, y, z] = at, size = (l: number, h: number, w: number): V3 => along === 'x' ? [l, h, w] : [w, h, l], off = (l: number, h: number, w: number): V3 => along === 'x' ? [x + l, y + h, z + w] : [x + w, y + h, z + l];
  b.box(s.grey, size(long, 0.07, 0.24), off(0, -0.035, 0)); for (const e of [-1, 1]) b.box(s.dark, size(0.05, 0.12, 0.26), off(e * long / 2, -0.06, 0));
  for (const w of [-0.06, 0.06]) b.rod(s.bulbs, off(-long / 2, -0.095, w), off(long / 2, -0.095, w), 0.018, 10);
  for (let k = -0.4; k <= 0.41; k += 0.2) b.box(s.steel, size(0.01, 0.012, 0.24), off(k * long, -0.13, 0));
  if (power > 0) s.room.lamp(off(0, -0.3, 0), color, power, on); if (hers > 0) s.stage.lamp(off(0, -0.75, 0), color, hers * HERS, on);
}
/** A battery lamp that takes over when the power is cut: a green one over doors, a red one elsewhere. */
export function emergency(s: Shared, _b: RoomBatch, w: Side, u: number, y: number, color: number, power = 9) {
  const m = new Solid({ color: 0x120404, emissive: color, emissiveIntensity: 0.2 }), off = () => (s.stage.game.powerOff ? 1 : 0.04);
  s.stage.each(({ seconds }) => { m.emissiveIntensity += (off() * 5 - m.emissiveIntensity) * Math.min(1, seconds * 3); });
  w.box(s.dark, u, y, 0.34, 0.16, 0.05).box(m, u, y, 0.28, 0.1, 0.04, 0.05); s.room.lamp(w.at(u, y, 0.3), color, power, off); s.stage.lamp(w.at(u, y, 1.2), color, power * 0.25, () => (s.stage.game.powerOff ? 1 : 0));
}

/** Photographed things in the light of this room. The same thing always gives the same material. */
export function props(s: Shared, b: RoomBatch) {
  const made = new Map<Material, Solid>();
  return (name: PropName, at: V3, turn: number | V3 = 0, scale = 1) => {
    const p = s.stage.prop(name); p.position.set(...at); if (typeof turn === 'number') p.rotation.y = turn; else p.rotation.set(...turn); p.scale.multiplyScalar(scale); p.updateMatrixWorld(true);
    p.traverse((o) => { if (!(o instanceof Mesh)) return; const from = o.material as MeshStandardMaterial; let m = made.get(from); if (!m) { made.set(from, m = s.room.dress(from.clone())); if (name === 'sack') m.color.set(0x8d8a84); /* years of dust */ } b.put(m, o.geometry, o.matrixWorld); });
  };
}

/** The needles of all gauges of a room. They fall back when the power is cut. */
export function needles(s: Shared, seen: () => boolean): InstancedMesh {
  const g = new BoxGeometry(0.8, 0.055, 0.02).translate(0.22, 0, 0), mesh = new InstancedMesh(g, s.black, Math.max(1, s.live.length)), turn = new Matrix4(), at = s.live.map((l) => l.turn);
  return swarm(s.stage, mesh, (k, m, time, seconds) => { const l = s.live[k]; if (!l) { m.makeScale(0, 0, 0); return; } const off = s.stage.game.powerOff; at[k]! += ((off ? 0 : l.turn) - at[k]!) * Math.min(1, seconds * 2); const t = at[k]! + (off ? 0 : l.shake * (Math.sin(time * 23 + k * 7) * 0.4 + Math.sin(time * 9.1 + k * 3) * 0.4 + Math.sin(time * 1.3 + k) * 0.8)); m.copy(l.m).multiply(turn.makeRotationZ(-(0.75 + t * 1.5) * Math.PI)); }, seen);
}
/** Drops that fall from a pipe, one after the other, and the places where they land. */
export function drips(s: Shared, from: V3[], floor: number, seen: () => boolean): InstancedMesh {
  const mesh = new InstancedMesh(new BoxGeometry(0.012, 0.07, 0.012), s.chrome, from.length);
  return swarm(s.stage, mesh, (k, m, time) => { const p = from[k]!, every = 1.6 + (k * 0.77) % 1.9, t = (time + k * 0.6) % every, y = p[1] - 4.9 * t * t; if (y < floor) m.makeScale(0, 0, 0); else m.makeTranslation(p[0], y, p[2]); }, seen);
}
export type { Signs };
