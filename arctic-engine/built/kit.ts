/** Parts from which harbour things are built, sorted by what they are made of, so everything of one kind can be drawn at once. */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, TorusGeometry, Vector2, Vector3, type Material, type Object3D, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { breathe } from '../gpu/breathe.ts';
import { compact, rooted, weathered } from './weathered.ts';
import { glazing } from './glazing.ts';

/** `hull` is the plating of a ship: painted steel, which floats and so has no marks of the tide. Steel, timber and concrete know the height of the water too. `plain` is rope, rubber, cloth, plastic and snow. */
export type Stuff = 'paint' | 'hull' | 'steel' | 'timber' | 'concrete' | 'plain' | 'glass' | 'ice';
export const SNOW = 0xe4ecf2, IRON = 0x33383b, GALV = 0x8b9396, RUBBER = 0x17191a, ROPE = 0x9c8a63, TAR = 0x4b3e30, OLD = 0x74675a, CEMENT = 0x8d8c86, YELLOW = 0xb07d1b;
export const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
export { smooth } from '../core/rolling.ts';
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Chance that is the same every time. */
export const chance = (seed: number) => { let s = seed * 7919 + 17; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
/** The same colour, darker or lighter. */
export const shade = (colour: number, k: number) => new Color(colour).multiplyScalar(k).getHex();

/** Gives a part its paint. Corners stay shared between triangles. */
export function tint(g: BufferGeometry, colour: number) {
  const n = g.attributes.position!.count, c = new Color(colour), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new BufferAttribute(a, 3)); g.deleteAttribute('uv'); if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i)); g.clearGroups(); return g;
}
export type Turn = readonly [number, number, number];
const seat = (g: BufferGeometry, x: number, y: number, z: number, turn?: Turn) => { if (turn) { g.rotateZ(turn[2]); g.rotateX(turn[0]); g.rotateY(turn[1]); } return g.translate(x, y, z); };
export const slab = (w: number, h: number, d: number, x: number, y: number, z: number, colour: number, turn?: Turn) => tint(seat(new BoxGeometry(w, h, d), x, y, z, turn), colour);
/** A box with its edges taken off, so they catch the light. */
export function block(w: number, h: number, d: number, x: number, y: number, z: number, colour: number, edge = 0.03, turn?: Turn) {
  const half = [w / 2, h / 2, d / 2] as const, at: number[] = [], normal: number[] = [], index: number[] = [];
  const face = (n: Vector3, list: Vector3[]) => { n.normalize(); if (list[1]!.clone().sub(list[0]!).cross(list[2]!.clone().sub(list[0]!)).dot(n) < 0) list.reverse(); const o = at.length / 3; for (const p of list) { at.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z); } for (let k = 2; k < list.length; k++) index.push(o, o + k - 1, o + k); };
  /** A corner of the box, moved to the edge of the face that looks along `axis`. */
  const p = (s: readonly number[], axis: number) => { const c = s.map((k, n) => k * (half[n]! - (n === axis ? 0 : edge))); return v(c[0]!, c[1]!, c[2]!); }, on = (e: [number, number][]) => { const c = [0, 0, 0]; for (const [n, k] of e) c[n] = k; return c; };
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const s of [1, -1]) {
    face(v(...on([[a, s]]) as [number, number, number]), ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([i, j]) => p(on([[a, s], [b, i], [c, j]]), a)));
    for (const i of [1, -1]) face(v(...on([[a, s], [b, i]]) as [number, number, number]), [p(on([[a, s], [b, i], [c, 1]]), a), p(on([[a, s], [b, i], [c, -1]]), a), p(on([[a, s], [b, i], [c, -1]]), b), p(on([[a, s], [b, i], [c, 1]]), b)]);
  } }
  for (const i of [1, -1]) for (const j of [1, -1]) for (const k of [1, -1]) face(v(i, j, k), [0, 1, 2].map((a) => p([i, j, k], a)));
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setIndex(index); return tint(seat(g, x, y, z, turn), colour);
}
/** Darker where less light comes: `f` for a place on the part. */
export function dim(g: BufferGeometry, f: (x: number, y: number, z: number) => number) { const p = g.attributes.position!, c = g.attributes.color as BufferAttribute; for (let n = 0; n < p.count; n++) { const k = f(p.getX(n), p.getY(n), p.getZ(n)); c.setXYZ(n, c.getX(n) * k, c.getY(n) * k, c.getZ(n) * k); } return g; }
/** A round bar between two places. */
export function rod(r: number, a: Vector3, b: Vector3, colour: number, sides = 6, r2 = r, closed = false) {
  const d = b.clone().sub(a), l = d.length(), g = new CylinderGeometry(r2, r, l, sides, 1, !closed); g.translate(0, l / 2, 0); g.applyQuaternion(new Quaternion().setFromUnitVectors(v(0, 1, 0), d.normalize())); return tint(g.translate(a.x, a.y, a.z), colour);
}
/** A square bar between two places, `w` wide and `h` high. */
export function bar(w: number, h: number, a: Vector3, b: Vector3, colour: number) {
  const d = b.clone().sub(a), l = d.length(), g = new BoxGeometry(w, h, l), z = d.normalize(), x = v(0, 1, 0).cross(z); if (x.lengthSq() < 1e-6) x.set(1, 0, 0); x.normalize();
  g.applyMatrix4(new Matrix4().makeBasis(x, z.clone().cross(x), z)); return tint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), colour);
}
export const lathe = (points: readonly (readonly [number, number])[], sides: number, colour: number, x = 0, y = 0, z = 0) => tint(new LatheGeometry(points.map(([r, h]) => new Vector2(r, h)), sides).translate(x, y, z), colour);
/** A rope or cable that hangs through. */
export function rope(a: Vector3, b: Vector3, sag: number, r: number, colour: number, n = 8, sides = 5) {
  const at = (k: number) => a.clone().lerp(b, k / n).add(v(0, -4 * sag * (k / n) * (1 - k / n), 0)); return Array.from({ length: n }, (_, k) => rod(r, at(k), at(k + 1), colour, sides));
}
export const ring = (R: number, r: number, colour: number, round = 14, sides = 6) => tint(new TorusGeometry(R, r, sides, round), colour);
/** An old car tyre in the plane of x and y. */
export function tyre(size = 0.31) {
  const g = new TorusGeometry(size * 0.72, size * 0.33, 7, 14), p = g.attributes.position!; for (let n = 0; n < p.count; n++) p.setZ(n, Math.max(-size * 0.27, Math.min(size * 0.27, p.getZ(n)))); return tint(g, RUBBER);
}
/** A curved plate: `f` for u and v from 0 to 1. It looks towards u × v, or away from it when flipped. */
export function sheet(f: (u: number, w: number) => Vector3, N: number, M: number, colour: number, flip = false) {
  const at: number[] = [], normal: number[] = [], index: number[] = [], e = 1e-3;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
    const u = i / N, w = j / M, p = f(u, w); at.push(p.x, p.y, p.z);
    const a = f(Math.min(1, u + e), w).sub(f(Math.max(0, u - e), w)), b = f(u, Math.min(1, w + e)).sub(f(u, Math.max(0, w - e))); a.cross(b).normalize().multiplyScalar(flip ? -1 : 1); normal.push(a.x, a.y, a.z);
    if (i < N && j < M) { const a = i * (M + 1) + j, b = a + M + 1; index.push(...(flip ? [a, b + 1, b, a, a + 1, b + 1] : [a, b, b + 1, a, b + 1, a + 1])); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setIndex(index); return tint(g, colour);
}
/** Flat faces with four corners each, against the clock as seen from outside. */
export function faces(list: readonly (readonly [Vector3, Vector3, Vector3, Vector3])[], colour: number) {
  const at: number[] = [], normal: number[] = [], index: number[] = [];
  list.forEach((q, k) => { const n = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0])); if (n.lengthSq() < 1e-10) n.copy(q[2]).sub(q[0]).cross(q[3].clone().sub(q[0])); n.normalize(); for (const p of q) { at.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z); } index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setIndex(index); return tint(g, colour);
}
export type Plan = readonly (readonly [x: number, z: number])[];
/** Walls between an outline at the bottom and one at the top. Outlines run from +z to +x: against the clock from above. */
export const sides = (low: Plan, y0: number, high: Plan, y1: number) => low.map(([x, z], n) => { const m = (n + 1) % low.length, [a, b] = low[m]!, [c, d] = high[m]!, [e, f] = high[n]!; return [v(x, y0, z), v(a, y0, b), v(c, y1, d), v(e, y1, f)] as const; });
/** A solid with an outline and flat ends. */
export function solid(low: Plan, y0: number, high: Plan, y1: number, colour: number) {
  const fan = (p: Plan, y: number, up: boolean) => { const c = v(p.reduce((s, q) => s + q[0], 0) / p.length, y, p.reduce((s, q) => s + q[1], 0) / p.length); return p.map(([x, z], n) => { const [a, b] = p[(n + 1) % p.length]!, q = v(x, y, z), r = v(a, y, b); return (up ? [c, q, r, r] : [c, r, q, q]) as unknown as readonly [Vector3, Vector3, Vector3, Vector3]; }); };
  return faces([...sides(low, y0, high, y1), ...fan(high, y1, true), ...fan(low, y0, false)], colour);
}

/** A few letters as strokes on a grid of 4 by 8, with their corners cut. */
const LETTERS: Record<string, string> = {
  A: '0006284640 0343', B: '00083847453404 3443413000', C: '4738180701103041', D: '00082846422000', E: '40000848 0434', F: '000848 0434', G: '47381807011030414424', H: '0008 4048 0444', I: '2028', J: '4841301001', K: '0008 4803 1540', L: '080040', M: '0008244840', N: '00084048', O: '010718384741301001', P: '00083847453404', R: '00083847453404 2440',
  S: '473818070514344341301001', T: '0848 2820', U: '080110304148', V: '082048', Y: '082448 2420', 0: '010718384741301001', 1: '172820', 2: '07183847450040', 3: '0718384745344341301001 3414', 4: '30380242', 5: '480804344341301001', 6: '4738180701103041433404', 7: '084810', 8: '14050718384745341403011030414334', 9: '0110304147381807051444', '-': '0444',
};
/** Painted letters. `at` puts a place on the line of text, `u` metres to the right and `w` up, on the thing. */
export function letters(text: string, high: number, colour: number, at: (u: number, w: number) => Vector3, thick = 0.16) {
  const k = high / 8, h = (high * thick) / 2, list: [Vector3, Vector3, Vector3, Vector3][] = [], all = text.length * k * 6 - k * 2; let from = -all / 2;
  for (const c of text) {
    for (const line of (LETTERS[c] ?? '').split(' ')) for (let n = 0; n + 3 < line.length; n += 2) {
      const [a, b, p, q] = [0, 1, 2, 3].map((i) => Number(line[n + i]) * k) as [number, number, number, number], l = Math.hypot(p - a, q - b); if (!l) continue;
      const x = ((p - a) / l) * h, y = ((q - b) / l) * h, put = (u: number, w: number) => at(from + u, w); list.push([put(a - x + y, b - y - x), put(p + x + y, q + y - x), put(p + x - y, q + y + x), put(a - x - y, b - y + x)]);
    }
    from += k * 6;
  }
  return faces(list, colour);
}

export class Kit {
  readonly parts = new Map<Stuff, BufferGeometry[]>();
  add(stuff: Stuff, ...list: (BufferGeometry | BufferGeometry[])[]) { let all = this.parts.get(stuff); if (!all) this.parts.set(stuff, all = []); all.push(...list.flat()); return this; }
  /** Fixes the wear to the thing as it stands now, at its own origin. `lift` keeps the marks of the sea off what stands on land, `along` makes twins differ. */
  root(lift = 0, along = 0) {
    // The top moves up twice as far, so rain leaves no streaks below it.
    for (const [stuff, list] of this.parts) for (const g of list) if (!g.attributes.spot) { const up = stuff === 'paint' ? 0 : lift; rooted(g, up, along, up * 2); }
    return this;
  }
  move(m: Matrix4) { for (const list of this.parts.values()) for (const g of list) g.applyMatrix4(m); return this; }
  join(other: Kit) { for (const [stuff, list] of other.parts) this.add(stuff, list); return this; }

  /** A window front in a flat face: dark rubber around the panes, which stand a little back from the edge. Corners as in `faces`. */
  windows([a, b, c, d]: readonly [Vector3, Vector3, Vector3, Vector3], many: number, post = 0.09, frame: number = IRON) {
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(), at = (u: number, w: number, out: number) => a.clone().lerp(b, u).lerp(d.clone().lerp(c, u), w).addScaledVector(n, out), on = ([u, w]: readonly [number, number], out: number) => at(u, w, out), wide = b.distanceTo(a), high = d.distanceTo(a);
    for (let k = 0; k < many; k++) {
      const u0 = (k + post / 2) / many, u1 = (k + 1 - post / 2) / many, r = 0.035, i = r / wide, j = r / high, o = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]] as const, p = [[u0 + i, j], [u1 - i, j], [u1 - i, 1 - j], [u0 + i, 1 - j]] as const;
      const rim: [Vector3, Vector3, Vector3, Vector3][] = []; for (let e = 0; e < 4; e++) { const f = (e + 1) % 4; rim.push([on(o[e]!, 0.03), on(o[f]!, 0.03), on(p[f]!, 0.03), on(p[e]!, 0.03)], [on(o[f]!, 0.03), on(o[e]!, 0.03), on(o[e]!, -0.01), on(o[f]!, -0.01)]); }
      this.add('plain', faces(rim, frame)); this.add('glass', faces([[on(p[0], 0.012), on(p[1], 0.012), on(p[2], 0.012), on(p[3], 0.012)]], 0xffffff));
    }
    return this;
  }
  /** Posts and bars along a line of places. */
  rail(line: readonly Vector3[], high = 1, colour = 0xc9c7bc, stuff: Stuff = 'paint', apart = 1.5, bars = 3) {
    const up = (p: Vector3, y: number) => p.clone().add(v(0, y, 0));
    for (let n = 1; n < line.length; n++) {
      const a = line[n - 1]!, b = line[n]!, many = Math.max(1, Math.round(a.distanceTo(b) / apart));
      for (let k = n === 1 ? 0 : 1; k <= many; k++) { const p = a.clone().lerp(b, k / many); this.add(stuff, rod(0.024, p, up(p, high), colour, 5)); }
      for (let k = 1; k <= bars; k++) this.add(stuff, rod(k === bars ? 0.026 : 0.014, up(a, (high * k) / bars), up(b, (high * k) / bars), colour, k === bars ? 6 : 4));
    }
    return this;
  }
  /** Two stiles and rungs from the foot to the top, `across` from one stile to the other. */
  ladder(a: Vector3, b: Vector3, across: Vector3, colour = GALV, stuff: Stuff = 'steel') {
    const h = across.clone().multiplyScalar(0.5), many = Math.round(a.distanceTo(b) / 0.3); for (const k of [-1, 1]) this.add(stuff, rod(0.026, a.clone().addScaledVector(h, k), b.clone().addScaledVector(h, k), colour, 5));
    for (let n = 1; n < many; n++) { const p = a.clone().lerp(b, n / many); this.add(stuff, rod(0.014, p.clone().sub(h), p.clone().add(h), colour, 4)); } return this;
  }
  tyres(at: readonly Vector3[], turn: number, size = 0.31, hung = 0.7) {
    for (const p of at) { const g = tyre(size).rotateY(turn).translate(p.x, p.y, p.z); this.add('plain', g, rod(0.014, p.clone().add(v(0, size * 0.7, 0)), p.clone().add(v(-Math.sin(turn) * size * 0.3, size + hung, -Math.cos(turn) * size * 0.3)), 0x51483a, 4)); } return this;
  }
  /** A layer of snow on something flat, thick in the middle, with a soft edge that is not quite straight. */
  snow(x: number, y: number, z: number, w: number, d: number, high = 0.12, seed = 1) {
    const N = Math.max(3, Math.min(9, Math.round(w / 0.6))), M = Math.max(3, Math.min(9, Math.round(d / 0.6))), bump = (a: number, b: number) => 0.5 + 0.28 * Math.sin(a * 5.1 + b * 3.3 + seed * 1.7) + 0.22 * Math.sin(b * 7.3 - a * 2.9 + seed * 2.3), round = (t: number) => 1 - Math.abs(t * 2 - 1) ** 5, eased = (t: number) => mix(t, 0.5 - 0.5 * Math.cos(t * Math.PI), 0.55);
    return this.add('plain', sheet((a, b) => { a = eased(a); b = eased(b); const e = round(a) * round(b), k = 1 - 0.05 * bump(b * 3, seed) * (1 - round(a)), l = 1 - 0.05 * bump(a * 3, seed + 4) * (1 - round(b)); return v(x + (a - 0.5) * w * k, y + 0.002 + high * Math.sqrt(Math.max(0, e)) * mix(0.55, 1.15, bump(a * w * 0.3, b * d * 0.3)), z + (b - 0.5) * d * l); }, N, M, SNOW, true));
  }
}

let looks: Record<Exclude<Stuff, 'ice'>, Material> | null = null;
/** For all stuff but ice, which comes from whoever draws it. */
export function materials(noise: Texture): Record<Exclude<Stuff, 'ice'>, Material> & { ice?: Material } {
  if (looks) return looks;
  const paint = weathered(noise, 'painted-steel', { age: 0.5, snow: 0.35 }), plain = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: DoubleSide }), glass = glazing('dark');
  return looks = {
    paint, hull: paint, steel: weathered(noise, 'steel', { age: 0.55, snow: 0.15, tidal: true }),
    timber: weathered(noise, 'timber', { age: 0.35, snow: 0.35, tidal: true }), concrete: weathered(noise, 'concrete', { age: 0.5, snow: 0.35, tidal: true }), plain, glass,
  };
}

/** So many triangles of one kind are drawn all at once, however far apart they are. */
const FEW = 26000;
const triangles = (list: readonly BufferGeometry[]) => list.reduce((n, g) => n + (g.index ?? g.attributes.position!).count / 3, 0);
/** Finished meshes that never move, with the small ones of the same material put together. */
export function joined(root: Object3D) {
  const sets = new Map<string, Mesh[]>(), all = new Group(); root.updateMatrixWorld(true);
  root.traverse((o) => { if (!(o instanceof Mesh)) return; const g = o.geometry as BufferGeometry, key = [(o.material as Material).uuid, o.castShadow, o.receiveShadow, !!g.index, ...Object.entries(g.attributes).map(([name, a]) => `${name} ${a.itemSize} ${a.normalized} ${a.array.constructor.name}`).sort()].join(); sets.set(key, [...(sets.get(key) ?? []), o]); });
  for (const list of sets.values()) {
    const placed = list.map((o) => (o.geometry as BufferGeometry).applyMatrix4(o.matrixWorld)), few = triangles(placed) <= FEW;
    for (const g of few ? [mergeGeometries(placed)!] : placed) { const { material, castShadow, receiveShadow, name } = list[0]!, o = new Mesh(g.attributes.piece ? compact(g) : g, material); Object.assign(o, { castShadow, receiveShadow, name }); all.add(o); }
  }
  return all;
}

/** Collects finished things and draws them by stuff and by part of the harbour, so few calls draw much and what is far behind the camera is left out. */
export class Yard {
  private readonly heaps = new Map<string, [Stuff, BufferGeometry[]]>();
  private readonly cell: number;
  constructor(cell = 80) { this.cell = cell; }
  add(kit: Kit) {
    for (const [kind, list] of kit.root().parts) for (const g of list) { const p = g.attributes.position!, stuff = kind === 'hull' ? 'paint' : kind, name = `${stuff} ${Math.floor(p.getX(0) / this.cell)} ${Math.floor(p.getZ(0) / this.cell)}`; let heap = this.heaps.get(name); if (!heap) this.heaps.set(name, heap = [stuff, []]); heap[1].push(g); }
  }
  /** `ice`: what frozen spray and icicles are made of, if there are any. */
  async build(noise: Texture, root = new Group(), ice?: Material) {
    const all: Partial<Record<Stuff, Material>> = { ...materials(noise), ice }, total = new Map<Stuff, [Stuff, BufferGeometry[], number]>();
    for (const [stuff, list] of this.heaps.values()) { let t = total.get(stuff); if (!t) total.set(stuff, t = [stuff, [], 0]); t[1].push(...list); t[2] += triangles(list); }
    // One call for all of it costs less than leaving out a few triangles.
    for (const [stuff, list] of [...[...total.values()].filter((t) => t[2] <= FEW), ...[...this.heaps.values()].filter(([stuff]) => total.get(stuff)![2] > FEW)]) {
      await breathe(); const g = mergeGeometries(list); if (!g) throw new Error('Parts of ' + stuff + ' do not fit together'); if (!all[stuff]) throw new Error('No material for ' + stuff); const o = new Mesh(compact(g), all[stuff]); o.name = 'harbour ' + stuff; o.castShadow = stuff !== 'glass' && stuff !== 'ice'; o.receiveShadow = true; root.add(o); }
    this.heaps.clear(); return root;
  }
}
