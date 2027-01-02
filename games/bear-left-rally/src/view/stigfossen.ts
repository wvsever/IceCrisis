/**
 * What makes the road up Trollstigen known, after photographs: the bridge of squared stone before the waterfall Stigfossen with its railing of iron, the blocks of rock on walls without mortar, and the low walls of concrete.
 * All of it stands where the rules have it, so what is seen is what a car hits. Only the shape of the arch and the walls under the blocks are drawn here alone.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material } from 'three';
import { attribute, float, floor, fract, min, mix, positionWorld, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { boulder, rockSurface } from '../../../../arctic-engine/land/rocks.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { CONCRETE, PILLAR, STEEL, type Body } from '../sim/solid.ts';
import type { Stage } from '../sim/stage.ts';
import { band, rubble } from './strynefjell.ts';

/** The arch: half its span as the road register has it, how far it rises, how deep the stone lies over it, and the slab on top that stands out. Rise and depth were read from photographs. */
const SPAN = 9.5, RISE = 5.2, CROWN = 1.25, SLAB = { high: 0.24, out: 0.14 } as const, HALF = 3.85;
type Draw = (from: number, to: number, outline: (s: number) => readonly (readonly [number, number])[]) => BufferGeometry;
const chance = (n: number, salt: number) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); }, UP = new Vector3(0, 1, 0);

/** Squared blocks of gneiss in level rows, dark with age, with pale runs of lime under the slab. `uv`: metres along a face, and up. */
function ashlar() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }), at = attribute('uv', 'vec2') as unknown as Node<'vec2'>, bent = texture(clouds(), at.mul(0.35)).z.sub(0.5), row = at.y.add(bent.mul(0.05)).div(0.34).toVar(), n = floor(row), along = at.x.add(bent.mul(0.07)).div(fract(n.mul(0.377)).mul(0.22).add(0.5)).add(fract(n.mul(0.618)).mul(3.7)).toVar(), k = floor(along);
  const edge = min(min(fract(along), fract(along).oneMinus()).mul(0.6), min(fract(row), fract(row).oneMinus()).mul(0.34)), joint = smoothstep(0.004, 0.03, edge.add(texture(clouds(), at.mul(2.1)).z.sub(0.5).mul(0.025))), own = fract(n.mul(12.9898).add(k.mul(78.233)).sin().mul(437.58)), grain = texture(clouds(), at.mul(1.1)).z, runs = smoothstep(0.5, 0.72, texture(clouds(), vec2(at.x.mul(0.21), at.y.mul(0.025))).z);
  m.colorNode = mix(vec3(0.07, 0.069, 0.067), mix(vec3(0.15, 0.151, 0.153), vec3(0.285, 0.283, 0.275), own).mul(grain.mul(0.9).add(0.55)), joint).mul(mix(float(1), float(1.5), runs)); m.roughnessNode = float(0.9); return m;
}
/** Poured in lengths of six metres: smooth and pale, darker where water runs off it. `uv`: metres along the road, and up. */
function concrete() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }), at = attribute('uv', 'vec2') as unknown as Node<'vec2'>, u = at.x.div(6), joint = smoothstep(0.0012, 0.0028, min(fract(u), fract(u).oneMinus())), cloud = texture(clouds(), vec2(at.x.mul(0.23), at.y.mul(0.5))).z, runs = texture(clouds(), vec2(at.x.mul(1.1), at.y.mul(0.09))).z, grain = texture(clouds(), at.mul(2.7)).z, foot = smoothstep(0, 0.28, at.y);
  m.colorNode = vec3(0.4, 0.398, 0.385).mul(cloud.mul(0.35).add(0.8)).mul(runs.mul(0.3).add(0.84)).mul(grain.mul(0.14).add(0.93)).mul(foot.mul(0.3).add(0.7)).mul(joint.mul(0.55).add(0.45)); m.roughnessNode = float(0.88); return m;
}
/** Flat faces of four corners each, with their own place in the picture. */
class Faces {
  private readonly at: number[] = []; private readonly uv: number[] = [];
  add(c: readonly (readonly [x: number, y: number, z: number, u: number, v: number])[]) { for (const k of [0, 1, 2, 0, 2, 3]) { const p = c[k]!; this.at.push(p[0], p[1], p[2]); this.uv.push(p[3], p[4]); } }
  get geometry() { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.computeVertexNormals(); return g; }
}

/** The vault from rock to rock over the river, the walls on it up to the road, the ring of wedge stones around its edge, and the slab. */
function bridge(stage: Stage, a: number, b: number, along: Draw, show: (g: BufferGeometry, m: Material) => void) {
  const { road, bed, level, hills } = stage, river = hills!.river!.map(([x, z]) => road.locate(x, z)).filter((p) => p.s > a && p.s < b).sort((p, q) => p.far - q.far)[0]?.s ?? (a + b) / 2, middle = Math.max(a + SPAN + 2, Math.min(b - SPAN - 2, river)), R = (SPAN * SPAN + RISE * RISE) / (2 * RISE), face = ashlar();
  const foot = (s: number, q: number) => { const p = road.pointAt(s, q); return bed.height(p.x, p.z) - 1.2 - level(s); }, vault = (s: number) => { const x = s - middle; return Math.abs(x) >= SPAN ? -Infinity : -CROWN - R + Math.sqrt(R * R - x * x); }, faces = new Faces(), ring = new Faces(), step = 0.5, many = Math.round((b - a + 4) / step);
  const point = (s: number, q: number, up: number) => { const p = road.pointAt(s, q); return [p.x, level(s) + up, p.z] as const; };
  for (let n = 0; n < many; n++) {
    const s0 = a - 2 + n * step, s1 = s0 + step, top = -SLAB.high, c = (s0 + s1) / 2, open = Math.abs(c - middle) < SPAN;
    for (const way of [-1, 1]) {
      const q = way * HALF, under = (s: number) => Math.min(top, open ? vault(Math.max(middle - SPAN + 1e-4, Math.min(middle + SPAN - 1e-4, s))) : foot(s, q)), corner = (s: number, up: number) => [...point(s, q, up), s, level(s) + up] as const, wall = [corner(s0, top), corner(s1, top), corner(s1, under(s1)), corner(s0, under(s0))]; faces.add(way > 0 ? wall : wall.reverse());
    }
  }
  // Below the springing the vault stands on walls that go down to the rock, seen from inside.
  for (const end of [-1, 1]) { const s = middle + end * SPAN, up = -CROWN - RISE, parts = 8; for (let k = 0; k < parts; k++) { const q0 = -HALF + (2 * HALF * k) / parts, q1 = q0 + (2 * HALF) / parts, low = Math.min(foot(s, q0), foot(s, q1), up) - 0.5, c = [[...point(s, q0, up), q0, level(s) + up], [...point(s, q1, up), q1, level(s) + up], [...point(s, q1, low), q1, level(s) + low], [...point(s, q0, low), q0, level(s) + low]] as const; faces.add(end > 0 ? c : [...c].reverse()); } }
  // The vault from below, in rows along it, and the wedge stones, which stand out by the breadth of two fingers.
  const wedges = 44, turn = Math.asin(SPAN / R), on = (k: number, r: number) => { const t = -turn + (2 * turn * k) / wedges; return [middle + Math.sin(t) * r, -CROWN - R + Math.cos(t) * r] as const; };
  for (let k = 0; k < wedges; k++) {
    const [s0, y0] = on(k, R), [s1, y1] = on(k + 1, R), u = (q: number) => q, v = (n: number) => n * 0.34 * 1.5; faces.add([[...point(s0, -HALF, y0), u(-HALF), v(k)], [...point(s0, HALF, y0), u(HALF), v(k)], [...point(s1, HALF, y1), u(HALF), v(k + 1)], [...point(s1, -HALF, y1), u(-HALF), v(k + 1)]]);
    const [p0, h0] = on(k, R + 0.62), [p1, h1] = on(k + 1, R + 0.62); for (const way of [-1, 1]) { const q = way * (HALF + 0.05), c = [[...point(p0, q, h0), k, 1], [...point(p1, q, h1), k + 1, 1], [...point(s1, q, y1), k + 1, 0], [...point(s0, q, y0), k, 0]] as const; ring.add(way > 0 ? c : [...c].reverse()); const lip = [[...point(s0, way * HALF, y0), k, 0], [...point(s0, q, y0), k, 0], [...point(s1, q, y1), k + 1, 0], [...point(s1, way * HALF, y1), k + 1, 0]] as const; ring.add(way > 0 ? lip : [...lip].reverse()); }
  }
  const wedge = new MeshStandardNodeMaterial({ metalness: 0 }), at = attribute('uv', 'vec2') as unknown as Node<'vec2'>, gap = smoothstep(0.02, 0.07, min(fract(at.x), fract(at.x).oneMinus())), own = fract(floor(at.x).mul(78.233).sin().mul(437.58)); wedge.colorNode = mix(vec3(0.06), mix(vec3(0.17, 0.171, 0.172), vec3(0.27, 0.268, 0.26), own), gap).mul(texture(clouds(), positionWorld.zy.add(positionWorld.xy).mul(0.7)).z.mul(0.8).add(0.6)); wedge.roughnessNode = float(0.9);
  face.side = wedge.side = DoubleSide; show(faces.geometry, face); show(ring.geometry, wedge);
  const out = HALF + SLAB.out, slab = new MeshStandardMaterial({ color: 0x8f908d, roughness: 0.88 }); show(along(a - 2, b + 2, () => [[-out, -0.03], [out, -0.03], [out, -SLAB.high], [-out, -SLAB.high]]), slab);
}

/** All of it. `along` draws an outline along the road. */
export function stigfossen(stage: Stage, along: Draw): Group {
  const root = new Group(), { road, ground, bed, level, edge, solid } = stage, show = (g: BufferGeometry, m: Material) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; root.add(o); return o; }; root.name = 'stigfossen'; for (const [a, b] of stage.bridges) bridge(stage, a, b, along, show);
  const sides = [-1, 1].map((way) => solid.all.filter((b) => b.side * way > 0).sort((a, b) => a.s - b.s)), rail = (made: Body['made']) => sides.flatMap((row) => row.filter((b) => b.kind === 'rail' && b.made === made)), y = (x: number, z: number) => ground.height(x, z), LONG = 160;
  // Concrete: steep on the side of the road with a foot that sends a wheel back, worn round on top.
  const wall = concrete(), r = CONCRETE.half, h = CONCRETE.high, shape = [[r, -0.7], [r, 0.12], [r * 0.72, 0.3], [r * 0.52, h - 0.05], [r * 0.36, h], [-r * 0.5, h], [-r * 0.68, h - 0.05], [-r, -0.7]] as const;
  wall.side = DoubleSide; const poured = new Map<number, Faces>();
  for (const b of rail('concrete')) {
    const way = Math.sign(b.side), l = Math.hypot(b.ax, b.az), nx = (b.az / l) * way, nz = (-b.ax / l) * way, p = road.pointAt(b.s), toRoad = (p.x - b.x) * nx + (p.z - b.z) * nz > 0 ? 1 : -1, key = Math.floor(b.s / LONG), f = poured.get(key) ?? new Faces(); poured.set(key, f);
    const at = (e: number, k: number) => { const x = b.x + b.ax * e, z = b.z + b.az * e, [q, up] = shape[k]!; return [x + nx * toRoad * q, y(x, z) + up, z + nz * toRoad * q, b.s + e * l, Math.max(0, up) + (k > 4 ? 1.3 : 0)] as const; }, flip = way < 0;
    for (let k = 0; k + 1 < shape.length; k++) { const c = [at(-1, k), at(1, k), at(1, k + 1), at(-1, k + 1)]; f.add(flip ? c.reverse() : c); }
    for (const e of [-1, 1] as const) if (!b.joined?.[e < 0 ? 0 : 1]) for (let k = 1; k + 2 < shape.length; k++) { const c = [at(e, 0), at(e, k), at(e, k + 1), at(e, k + 2)]; f.add(e < 0 === flip ? c.reverse() : c); }
  }
  for (const f of poured.values()) show(f.geometry, wall);
  // The railing: three pipes between round posts, painted dark.
  const iron = new MeshStandardMaterial({ color: 0x24211f, roughness: 0.55, metalness: 0.5 }), steel = rail('steel'), posts = new InstancedMesh(new CylinderGeometry(0.035, 0.035, STEEL.high + 0.25, 8).translate(0, (STEEL.high - 0.25) / 2, 0), iron, Math.max(1, steel.length * 3)), pipes = new InstancedMesh(new CylinderGeometry(1, 1, 1, 8), iron, Math.max(1, steel.length * 3)); let n = 0, m = 0;
  for (const b of steel) {
    const end = (e: number, up: number) => { const x = b.x + b.ax * e, z = b.z + b.az * e; return new Vector3(x, y(x, z) + up, z); };
    for (const [up, thick] of [[STEEL.high - 0.04, 0.042], [0.7, 0.028], [0.36, 0.028]] as const) { const p = end(-1, up), q = end(1, up), d = q.clone().sub(p); pipes.setMatrixAt(m++, new Matrix4().compose(p.add(q).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(UP, d.clone().normalize()), new Vector3(thick, d.length(), thick))); }
    for (const e of b.joined?.[1] ? [-1, 0] : [-1, 0, 1]) posts.setMatrixAt(n++, new Matrix4().setPosition(end(e, 0)));
  }
  posts.count = n; pipes.count = m; for (const o of [posts, pipes]) { o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); root.add(o); }
  // Square pillars of the same pale stone at the four ends of it, each under a flat cap.
  const pale = new MeshStandardMaterial({ color: 0xa3a29b, roughness: 0.9 }); for (const b of solid.all) if (b.made === 'pillar') { const p = road.pointAt(b.s), w = PILLAR.half * 1.72, foot = y(b.x, b.z); for (const [wide, tall, up] of [[w, PILLAR.high + 0.4, (PILLAR.high - 0.4) / 2 - 0.08], [w * 1.16, 0.16, PILLAR.high - 0.08]] as const) { const o = show(new BoxGeometry(wide, tall, wide), pale); o.position.set(b.x, foot + up, b.z); o.rotation.y = Math.atan2(p.tx, p.tz); } }
  // Blocks of rock as they came out of the mountain, higher than wide, and the walls without mortar on which they stand where the land falls away.
  const rock = new MeshStandardNodeMaterial({ metalness: 0 }); Object.assign(rock, rockSurface({ snow: float(0), rough: float(0.9), bands: float(0.6), deep: vec3(0.15, 0.147, 0.14), light: vec3(0.43, 0.42, 0.395) }));
  const shapes = [5, 11, 18, 27, 34, 41].map((seed) => { const g = boulder(seed, 0.07); g.computeBoundingBox(); const b = g.boundingBox!; return g.translate(-(b.max.x + b.min.x) / 2, -b.min.y, -(b.max.z + b.min.z) / 2).scale(2 / (b.max.x - b.min.x), 1 / (b.max.y - b.min.y), 2 / (b.max.z - b.min.z)); }), blocks = solid.all.filter((b) => b.kind === 'guard' && !b.made), dry = rubble();
  for (let k = 0; k * LONG < road.length; k++) shapes.forEach((g, kind) => {
    const own = blocks.filter((b) => Math.floor(b.s / LONG) === k && b.id % shapes.length === kind); if (!own.length) return; const o = new InstancedMesh(g, rock, own.length), sunk = 0.3;
    own.forEach((b, i) => { const p = road.pointAt(b.s), low = bed.height(b.x, b.z); o.setMatrixAt(i, new Matrix4().compose(new Vector3(b.x, low - sunk, b.z), new Quaternion().setFromAxisAngle(UP, Math.atan2(p.tx, p.tz) + (chance(b.id, 1) - 0.5) * 0.6).multiply(new Quaternion().setFromAxisAngle(new Vector3(chance(b.id, 2) - 0.5, 0, chance(b.id, 3) - 0.5).normalize(), 0.18 * chance(b.id, 4))), new Vector3(b.r * 0.85, b.top - low + sunk, b.r * (1.05 + 0.3 * chance(b.id, 5))))); });
    o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); root.add(o);
  });
  sides.forEach((row, side) => {
    const way = side ? 1 : -1, stands = row.filter((b) => b.kind === 'guard' && !b.made || b.made === 'concrete'), foot = [edge + 0.15, edge + 0.6, edge + 1.1, edge + 1.7, edge + 2.3, edge + 3].map((v) => v * way);
    for (let i = 0; i < stands.length;) { let j = i; while (j + 1 < stands.length && stands[j + 1]!.s - stands[j]!.s < 6) j++; for (let s = stands[i]!.s - 1; s < stands[j]!.s + 1;) { let to = s; const falls = (q: number) => { const p = road.pointAt(q, way * (edge + 3)); return level(q) - bed.height(p.x, p.z) > 1.3 && road.locate(p.x, p.z).far > edge + 2.6; }; while (to < stands[j]!.s + 1 && to - s < 84 && falls(to)) to += 2; if (to - s > 5) show(band(stage, s, to, foot, () => 0.07), dry); s = Math.max(to, s + 2); } i = j + 1; }
  });
  return root;
}
/** Short white dashes at both edges and no line in the middle: three metres painted, three not. */
export const dashed = (along: Node<'float'>) => step(fract(along.div(6)), 0.5);
