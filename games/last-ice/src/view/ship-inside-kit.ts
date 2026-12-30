import { BoxGeometry, BufferAttribute, BufferGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Path, Shape, TorusGeometry, Vector2, Vector3, type Material } from 'three';
import type { V3 } from '../sim/solid';
import type { PropName } from './assets';
import { Batch } from './kit';
import type { SignName, Signs } from './ship-inside-signs';
import { swarm, type RoomLight } from './ship-inside-light';
import type { Stage } from './stage';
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

const n = (v: number) => v.toFixed(3);
/** GLSL for the walls of a room. */
export const glsl = {
  /** What is near a corner gets less light. */
  corners: (lo: V3, hi: V3, reach = 1.6, least = 0.42) => `{ vec3 dd = min(W - vec3(${lo.map(n).join()}), vec3(${hi.map(n).join()}) - W) + step(0.5, aN) * 99.0; dd = 1.0 - (1.0 - smoothstep(-0.2, ${n(reach)}, dd)) * ${n(1 - least)}; albedo *= dd.x * dd.y * dd.z; }`,
  /**
   * Ship's plate under many coats of paint: welded from plates of `wide` by `high` starting at `low`, pulled in a little between the frames,
   * glossy with brush marks, chipped where things hit it, with rust that starts at seams and runs down.
   */
  steel: (o: { /** Changes `vec3 coat`, the colour of the paint. */ coat?: string; wide: number; high: number; low: number; frame?: number; rust?: number; chips?: number; gloss?: number; deck?: number }) => `{
    bool alongZ = aN.x > aN.z; float h = alongZ ? W.z : W.x; vec2 q = aN.y > 0.6 ? W.xz : vec2(h, W.y); vec3 along = alongZ ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), upw = aN.y > 0.6 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0); if (aN.y > 0.6) along = vec3(1.0, 0.0, 0.0);
    float mid = texture2D(pWear, q * 0.13 + 0.3).r, fine = texture2D(pWear, q * 0.9).r, tiny = texture2D(pWear, q * 5.3 + 0.7).r, wet = fwidth(q.x) + fwidth(q.y);
    float light = dot(albedo, vec3(0.333)) / max(1e-3, dot(pTint, vec3(0.333))); vec3 coat = pTint; ${o.coat ?? ''} albedo = coat * mix(1.0, clamp(light, 0.6, 1.3), 0.25) * (0.86 + 0.28 * mid); metal = 0.0; pLean *= 0.12; shade = mix(1.0, shade, 0.4);
    vec2 lean = vec2(sin(h * ${n(6.2832 / (o.frame ?? 1))}) * 0.045, sin(q.y * ${n(6.2832 / 0.68)}) * 0.03) * (0.3 + 1.4 * mid) + (vec2(texture2D(pWear, q * vec2(3.1, 0.7)).r, texture2D(pWear, q * 1.9 + 0.5).r) - 0.5) * 0.05;
    rough = ${n(o.gloss ?? 0.34)} + (mid - 0.5) * 0.3 + (tiny - 0.5) * 0.14;
    /* seams */
    float row = floor((q.y - ${n(o.low)}) / ${n(o.high)}), dy = q.y - ${n(o.low)} - row * ${n(o.high)}, up = ${n(o.high)} - dy, x = q.x / ${n(o.wide)} + 0.37 * mod(row, 2.0), dx = (fract(x) - 0.5) * ${n(o.wide)}; dx = (0.5 * ${n(o.wide)} - abs(dx)) * sign(dx);
    float sy = min(dy, up) == dy ? dy : -up, ny = 1.0 - smoothstep(0.012, 0.016 + wet, abs(sy)), nx = 1.0 - smoothstep(0.012, 0.016 + wet, abs(dx)), clear = 1.0 - smoothstep(0.004, 0.012, wet);
    lean.y -= ny * clamp(sy / 0.014, -1.0, 1.0) * 0.8; lean.x -= nx * clamp(dx / 0.014, -1.0, 1.0) * 0.8; lean += clear * vec2(ny * sin(q.x * 420.0), nx * sin(q.y * 420.0)) * 0.28;
    shade *= 1.0 - 0.3 * max(smoothstep(0.05, 0.014, abs(sy)), smoothstep(0.05, 0.014, abs(dx)));
    /* old doubler plates: a few squares of newer paint */
    vec2 cell = floor(q / vec2(3.7, 2.3)), in2 = fract(q / vec2(3.7, 2.3)) * vec2(3.7, 2.3) - vec2(1.0, 0.7), rnd = fract(sin(vec2(dot(cell, vec2(12.7, 78.2)), dot(cell, vec2(39.3, 11.1)))) * 43758.5); vec2 e2 = vec2(0.35, 0.28) + rnd.yx * 0.35 - abs(in2 - rnd); float ed = min(e2.x, e2.y); if (rnd.x > 0.62 && aN.y < 0.6) { albedo *= 1.0 + 0.09 * step(0.0, ed); float rim = smoothstep(0.02, 0.006, abs(ed)); shade *= 1.0 - rim * 0.45; lean += rim * 0.35 * sign(in2 - rnd) * vec2(step(e2.x, e2.y), step(e2.y, e2.x)); }
    /* hands, shoulders and boots */
    float over = W.y - ${n(o.deck ?? o.low)}; if (aN.y < 0.6) { float hands = smoothstep(0.5, 0.72, texture2D(pWear, q * 0.47 + 0.11).r * 0.55 + tiny * 0.45) * smoothstep(0.7, 1.1, over) * smoothstep(2.3, 1.6, over); albedo *= 1.0 - hands * 0.45; rough += hands * 0.22;
      float kick = smoothstep(0.52, 0.66, texture2D(pWear, vec2(q.x * 0.33, q.y * 2.6)).r) * smoothstep(0.75, 0.2, over); albedo *= 1.0 - kick * 0.6; albedo *= 0.55 + 0.45 * smoothstep(0.0, 0.5, over + mid * 0.3); }
    /* chips down to red lead and rust */
    float near = max(smoothstep(0.35, 0.0, abs(sy)), smoothstep(0.25, 0.0, abs(dx))), c = fine * 0.45 + tiny * 0.4 + mid * 0.25, edge = ${n(0.785 - 0.05 * (o.chips ?? 1))} - near * 0.055 - smoothstep(0.9, 0.1, over) * 0.05, chip = smoothstep(edge, edge + 0.012 + wet, c), lip = smoothstep(edge - 0.03, edge, c) - chip;
    albedo = mix(albedo, albedo * 1.35, lip * 0.5); albedo = mix(albedo, mix(vec3(0.16, 0.05, 0.028), vec3(0.055, 0.026, 0.016), smoothstep(edge + 0.02, edge + 0.07, c)), chip); rough = mix(rough, 0.85, chip); lean -= lip * 0.25;
    /* rust weeps from the seams and from the chips on them */
    if (aN.y < 0.6) { float src = smoothstep(${n(0.66 - 0.12 * (o.rust ?? 1))}, 0.86, texture2D(pWear, vec2(q.x * 0.21, row * 0.37)).r * 0.55 + texture2D(pWear, vec2(q.x * 1.3, row * 0.71)).r * 0.55), run = texture2D(pWear, vec2(q.x * 2.1, q.y * 0.05 + row * 0.3)).r, wide2 = texture2D(pWear, vec2(q.x * 7.0, q.y * 0.11)).r, len = src * (0.35 + 2.2 * run * run);
      float weep = src * smoothstep(len, 0.0, up) * smoothstep(0.32, 0.62, run * 0.6 + wide2 * 0.5) * ${n(o.rust ?? 1)}; weep = clamp(weep * 1.5, 0.0, 1.0);
      albedo = mix(albedo, albedo * vec3(0.72, 0.42, 0.24) + vec3(0.025, 0.008, 0.0), weep * 0.85); albedo = mix(albedo, vec3(0.13, 0.05, 0.022), weep * smoothstep(0.35, 0.02, up) * 0.8); rough = mix(rough, 0.75, weep * 0.8); }
    pLean += along * lean.x + upw * lean.y; }`,
  /** Painted panels of 1.2 m with narrow strips between them, for rooms where people live; darker below the handrail, scuffed by boots, yellowed by smoke above. */
  cabin: `{ float h = aN.x > aN.z ? W.z : W.x, e = abs(fract(h / 1.2) - 0.5) * 1.2, w = fwidth(h); vec2 c = vec2(h, W.y); float a = texture2D(pWear, c * 0.21).r, d = texture2D(pWear, c * 2.9).r, f = texture2D(pWear, c * 9.0).r;
    albedo = vec3(0.402, 0.413, 0.371) * (0.88 + 0.14 * a + 0.05 * d); metal = 0.0; pLean *= 0.1; rough = 0.42 + (d - 0.5) * 0.2; shade = 1.0; float strip = smoothstep(0.572 - w, 0.576, e); albedo *= 1.0 - strip * 0.3; pLean += (aN.x > aN.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)) * smoothstep(0.58, 0.572, e) * smoothstep(0.56, 0.572, e) * sign(fract(h / 1.2) - 0.5) * 0.7;
    vec2 g = vec2(e - 0.588, (fract(W.y / 0.42) - 0.5) * 0.42); albedo *= 1.0 - 0.5 * smoothstep(0.008 + w, 0.006, length(g));
    albedo = mix(albedo, albedo * vec3(0.9, 0.82, 0.64), smoothstep(19.2, 20.4, W.y + (a - 0.5) * 1.5) * 0.7);
    float hands = smoothstep(0.52, 0.72, texture2D(pWear, c * 0.5 + 0.1).r * 0.5 + d * 0.5) * smoothstep(17.9, 18.2, W.y) * smoothstep(19.4, 18.7, W.y); albedo *= 1.0 - hands * 0.35;
    if (W.y < 18.02) { albedo = vec3(0.075, 0.1, 0.1) * (0.8 + 0.4 * a); rough = 0.36 + d * 0.2; float scuff = smoothstep(0.56, 0.66, texture2D(pWear, vec2(h * 0.35, W.y * 2.4)).r * 0.8 + f * 0.2) * smoothstep(17.8, 17.2, W.y); albedo = mix(albedo, vec3(0.012), scuff * 0.5); float chip = smoothstep(0.75, 0.77, d * 0.5 + f * 0.5); albedo = mix(albedo, vec3(0.2, 0.19, 0.17), chip); } if (W.y < 17.12) { albedo = vec3(0.012); rough = 0.4; } }`,
  /** White frost and damp above a height, thickest in corners and on bolts. */
  frost: (mask: string) => `{ float a = texture2D(pWear, (aN.x > aN.z ? W.zy : W.xy) * 0.35).r, b = texture2D(pWear, (aN.x > aN.z ? W.zy : W.xy) * 1.3).r * 0.65 + texture2D(pWear, (aN.x > aN.z ? W.yz : W.yx) * 3.1).r * 0.35, k = smoothstep(0.35, 0.75, (${mask}) + (a - 0.5) * 0.9 + (b - 0.5) * 0.45); albedo = mix(albedo, vec3(0.5, 0.58, 0.64) * (0.45 + b * 0.9), k * 0.8); rough = mix(rough, 0.55 + b * 0.4, k); pLean += k * (b - 0.5) * vec3(0.7); metal *= 1.0 - k; }`,
  /** Black and yellow stripes, scraped off by use, where `mask` is above zero. */
  stripes: (mask: string) => `{ float s = (W.x + W.y + W.z) * 1.9, w = fwidth(s) + 0.02, t = abs(fract(s) - 0.5) - 0.25, a = texture2D(pWear, (aN.y > 0.6 ? W.xz : aN.x > aN.z ? W.zy : W.xy) * 0.37).r, b = texture2D(pWear, (aN.y > 0.6 ? W.xz : aN.x > aN.z ? W.zy : W.xy) * 3.1).r, m = clamp(${mask}, 0.0, 1.0) * smoothstep(0.63, 0.57, a * 0.6 + b * 0.4);
    albedo = mix(albedo, mix(vec3(0.014), vec3(0.42, 0.26, 0.03), smoothstep(-w, w, t)) * (0.65 + 0.7 * b), m * 0.94); rough = mix(rough, 0.45, m); metal *= 1.0 - m; }`,
};
/** Paint on small things: worn through at the edges, dusty on top, a chip here and there. */
const WORN = '{ vec2 c = aN.y > 0.6 ? P.xz : aN.x > aN.z ? P.zy : P.xy; float a = texture2D(pWear, c * 1.3 + P.yx * 0.2).r, b = texture2D(pWear, c * 7.3 + 0.3).r, chip = max(vEdge * smoothstep(0.4, 0.5, a * 0.6 + b * 0.4), smoothstep(0.7, 0.73, a * 0.5 + b * 0.5)); float light = dot(albedo, vec3(0.333)) / max(1e-3, dot(pTint, vec3(0.333))); albedo = pTint * mix(1.0, clamp(light, 0.5, 1.4), 0.35) * (0.72 + 0.5 * a); metal *= 0.3; pLean *= 0.35; shade = mix(1.0, shade, 0.5); rough = 0.36 + (b - 0.5) * 0.25 + (a - 0.5) * 0.2; albedo = mix(albedo, mix(vec3(0.1, 0.04, 0.02), vec3(0.2, 0.19, 0.18), step(0.55, b)), chip * 0.9); rough = mix(rough, 0.6, chip); metal = mix(metal, 0.6, chip * step(0.55, b)); if (vN0.y > 0.6) { albedo = mix(albedo, vec3(0.16, 0.14, 0.11), 0.3 * smoothstep(0.3, 0.7, a)); rough += 0.2; } }';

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
  const paint = (tint: number, size = 1) => room.photo('paint', { size, tint, paint: 1, round: true, own, extra: WORN }), plain = (color: number, roughness: number, metalness = 0, emissive = 0) => room.dress(new MeshStandardMaterial({ color, roughness, metalness, emissive }));
  const inked = (m: MeshStandardMaterial) => room.dress(m.clone());
  return {
    stage, room, live: [] as { m: Matrix4; turn: number; shake: number }[],
    signs: { quad: letters.quad, print: inked(letters.print), lit: letters.lit },
    paint,
    steel: room.photo('plates', { size: 1.1, tint: 0xa3a7a8, paint: 0.8, round: true, own, metal: 0.85, rough: 0.85, extra: 'albedo *= 0.75 + grain * 0.5; { float b = texture2D(pWear, (P.xz + P.yy) * 0.9).r; float r = smoothstep(0.62, 0.74, b * 0.6 + grain * 0.4); albedo = mix(albedo, vec3(0.12, 0.05, 0.025), r * 0.8); metal *= 1.0 - r; rough = mix(rough, 0.9, r); }' }),
    dark: paint(0x24292b), grey: paint(0x8a938e), white: paint(0xb9bcb2), red: paint(0x8e2417, 0.8), yellow: paint(0xa87a14, 0.8), blue: paint(0x25445c), green: paint(0x3f5a4c), orange: paint(0xa84a14),
    /** Sheet metal around insulation: dull, dented, taped. */
    tin: room.photo('panel', { size: 0.9, tint: 0xb4b7b6, paint: 1, round: true, own, metal: 1.6, rough: 0.8, relief: 1.2, extra: 'metal = 0.85; rough = 0.34 + grain * 0.25; { float b = texture2D(pWear, P.xz * 1.1 + P.yy * 0.9).r; albedo = pTint * (0.6 + 0.5 * b); pLean += (vec3(b, texture2D(pWear, P.zy * 1.3).r, texture2D(pWear, P.xy * 1.2).r) - 0.5) * 0.35; }' }),
    lagging: room.photo('snow-crust', { size: 0.6, tint: 0xa79f8a, paint: 1, round: true, own, relief: 0.35, rough: 1.1, metal: 0, extra: 'albedo = pTint * (0.6 + grain * 0.6); { float b = texture2D(pWear, P.xz * 0.9 + P.yy * 0.7).r; albedo *= mix(vec3(1.0), vec3(0.45, 0.32, 0.2), smoothstep(0.58, 0.72, b)); }' }),
    rubber: plain(0x0d0e0f, 0.72), chrome: plain(0xa9aeb0, 0.14, 1), brass: plain(0x9a7433, 0.32, 0.9), copper: plain(0x9a5433, 0.3, 0.9), wood: room.photo('paint', { size: 1, tint: 0x553620, paint: 1, own, metal: 0, relief: 0, extra: '{ vec2 c = aN.y > 0.6 ? P.xz : aN.x > aN.z ? P.zy : P.xy; float a = texture2D(pWear, c.yx * vec2(5.0, 0.35)).r, b = texture2D(pWear, c.yx * vec2(17.0, 0.7) + 0.3).r, d = texture2D(pWear, c * 1.7).r; albedo = pTint * (0.35 + 0.9 * smoothstep(0.25, 0.75, a * 0.6 + b * 0.4)) * (0.8 + 0.3 * d); albedo = mix(albedo, albedo * 1.6 + 0.02, vEdge * 0.6); rough = 0.3 + d * 0.25; metal = 0.0; shade = 1.0; }' }), black: plain(0x070809, 0.34), leather: room.photo('snow-crust', { size: 0.35, tint: 0x1a1614, paint: 1, round: true, own, metal: 0, relief: 0.25, extra: '{ float b = texture2D(pWear, P.xz * 2.1 + P.yy).r; albedo = pTint * (0.6 + b * 0.8 + vEdge * 1.4); rough = 0.38 + b * 0.25; }' }), cloth: plain(0x4a1d14, 0.95), navy: plain(0x141d2b, 0.95), glass: plain(0x0a1114, 0.06), paper: plain(0xb8b29c, 0.9),
    /** Oil behind glass with a lamp at its back. */
    amber: plain(0x3a1c04, 0.1, 0, 0x8a3c08),
    bulbs: stage.bulbs,
  };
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
  const m = new MeshStandardMaterial({ color: 0x120404, emissive: color, emissiveIntensity: 0.2 }), off = () => (s.stage.game.powerOff ? 1 : 0.04);
  s.stage.each(({ seconds }) => { m.emissiveIntensity += (off() * 5 - m.emissiveIntensity) * Math.min(1, seconds * 3); });
  w.box(s.dark, u, y, 0.34, 0.16, 0.05).box(m, u, y, 0.28, 0.1, 0.04, 0.05); s.room.lamp(w.at(u, y, 0.3), color, power, off); s.stage.lamp(w.at(u, y, 1.2), color, power * 0.25, () => (s.stage.game.powerOff ? 1 : 0));
}

/** Photographed things in the light of this room. The same thing always gives the same material. */
export function props(s: Shared, b: RoomBatch) {
  const made = new Map<Material, MeshStandardMaterial>();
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
