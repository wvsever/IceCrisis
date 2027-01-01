/**
 * Fur for the bears, only on WebGPU: thousands of tapered locks that grow out of the skin of the approved model. Where they grow, how long they are, which
 * way they lie and to which clump they belong is worked out once from the model. Before each picture one compute pass moves the roots along with the skeleton
 * and lets every lock swing on a damped spring; the vertex shader then only draws out each lock as a ribbon that faces the eye.
 */
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Quaternion, SkinnedMesh, Vector3, Vector4, type Material, type MeshStandardMaterial, type Object3D, type PerspectiveCamera } from 'three';
import { skyShine } from '../tsl/film.ts';
import { BearBody } from './body.ts';
import { FUR_CAPSULES, furContactScaleNode } from './fur-contact.ts';
import { coatFiber, FIBER_OPTICS, fiberAzimuthNode, packFiberCoverage } from './fiber-optics.ts';
import { MeshStandardNodeMaterial, PhysicalLightingModel, StorageBufferAttribute, type ComputeNode, type Node, type NodeBuilder, type WebGPURenderer } from 'three/webgpu';
import {
  attribute, cameraPosition, computeKernel, cos, cross, diffuseColor, dot, float, floor, Fn, fract, If, instanceIndex, length, Loop, max, mix, modelWorldMatrixInverse, normalize, normalLocal, normalView, positionGeometry, positionLocal, positionViewDirection,
  fwidth, sin, smoothstep, storage, texture, transformNormalToView, uint, uniform, uniformArray, unpackSnorm4x8, unpackUnorm4x8, varying, vec3, vec4,
} from 'three/tsl';
import { shared as inPicture } from '../tsl/uniforms.ts';
import { FurLockHistory } from './fur-lock-history.ts';
import { drawGuideFibres, fineFibres, guideFibreGeometry } from './guide-fibres.ts';
import { wetClumpOffset, wetSpring, wetSpringNode } from './fur-wet-response.ts';
import { readAuthoredGroom, groomTriangleWeight, groomFaceAt, blendGroomDirection } from './authored-groom.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;
/** Four small numbers out of one; the types of three.js do not know what comes out. */
const four = (n: Node) => unpackUnorm4x8(n as Node<'uint'>) as unknown as Vec4, signed = (n: Node) => unpackSnorm4x8(n as Node<'uint'>) as unknown as Vec4;

/** Off leaves the bears as they were: for WebGL 2, and with `?debug&fur=0` to measure what it costs. */
export const FUR = { on: false, contact: true, fine: true, /** What the last picture took. */ cost: { bears: 0, locks: 0, fibres: 0 } };
/** Locks on your own bear and on each other one, in whole groups of the compute pass, and how many bears there can be. */
const GROUP = 64, OWN = 800 * GROUP, OTHER = 300 * GROUP, BEARS = 8, BONES = 41, ROOM = OWN + OTHER * (BEARS - 1);
/** The spring of a lock: how fast it swings, in radians a second, and how soon that dies down. */
// Spring coefficients live with the wet-response contract.

const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (n: number, s: number) => { const v = Math.sin(n * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v); };

// ---- The coat, once for all bears ----
/** The skin is drawn this part of `thick` below where the model has it. */
const SUNK = 0.42;
/** Groomed hair lies down, so it stands much less high than it is long. Its skin lies deeper, and its roots just below that: with roots at a part of their length, flat hair would stay under the skin and leave bald places. */
const DEEPER = 1.45;
/** How far below the skin of the model a lock starts, as a part of its length: just under the skin as it is drawn, and never deeper than 0.3. `thick` is that of its place. */
export const rootDepth = (thick: number, length: number) => Math.min(0.3, (thick * SUNK * 1.05) / Math.max(1e-6, length));
interface Coat { spots: Float32Array; looks: Uint32Array; colours: Uint32Array; wetClumps: Uint32Array; /** Length of the hair at every point of the skin, in metres of the model. */ thick: Float32Array }
const pack = (x: number, y: number, z: number, w: number) => ((Math.round(x) & 255) | ((Math.round(y) & 255) << 8) | ((Math.round(z) & 255) << 16) | ((Math.round(w) & 255) << 24)) >>> 0;

/** Length of the hair, in metres of the model, which is drawn 1.75 times as large. `name` is the bone that counts most. */
function long(name: string, y: number, z: number): number {
  if (/^(jaw|tongue|lid)/.test(name) || name === 'head') return 0.005 + 0.016 * smooth(0.5, 0.36, z);
  if (name.startsWith('ear')) return 0.013;
  if (/^(fingers|toes)/.test(name)) return 0.011;
  if (/^(paw|foot)/.test(name)) return 0.021;
  if (/^(forearm|upperarm|shin)/.test(name)) return 0.041;
  if (name === 'neck2') return 0.034; if (name === 'neck1') return 0.045;
  if (/^(ham|thigh|tail|pelvis)/.test(name)) return 0.046;
  return 0.035 + 0.012 * smooth(0.45, 0.3, y);
}

function groom(skin: SkinnedMesh): Coat {
  const g = skin.geometry, P = g.attributes.position!, N = g.attributes.normal!, UV = g.attributes.uv!, J = g.attributes.skinIndex!, W = g.attributes.skinWeight!, index = g.index!, { bones, boneInverses } = skin.skeleton, tris = index.count / 3;
  const authored = readAuthoredGroom(g);
  // Colour is a shading input. Only legacy coats use brightness as the root mask.
  const size = 512, canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const x2 = canvas.getContext('2d', { willReadFrequently: true })!; x2.drawImage((skin.material as MeshStandardMaterial).map!.image as HTMLImageElement, 0, 0, size, size); const picture = x2.getImageData(0, 0, size, size).data;
  // The way of the hair: along the limbs to the paws, and along the body from the nose to the tail.
  const place = boneInverses.map((m) => new Vector3().setFromMatrixPosition(new Matrix4().copy(m).invert())), id = new Map(bones.map((b, n) => [b, n])), names = bones.map((b) => b.name);
  const flow = bones.map((b, n) => {
    if (/^(ham|scapula)/.test(b.name)) return new Vector3(0, -0.85, -0.5).normalize(); if (b.name.startsWith('ear')) return new Vector3(0, 0.9, -0.4).normalize(); if (/^(belly|pelvis|tail|lid)/.test(b.name)) return new Vector3(0, -0.25, -1).normalize();
    const next = b.children.find((c) => id.has(c as never) && !/^(ear|lid|belly|scapula|ham|thigh|tail)/.test(c.name)), to = next ? place[id.get(next as never)!]!.clone().sub(place[n]!) : new Vector3(0, 0, 1);
    if (to.lengthSq() < 1e-8) to.set(0, 0, 1); if (/^(root|body|chest|neck|head|jaw|tongue)/.test(b.name)) to.negate(); if (/^(fingers|toes)/.test(b.name)) to.set(0, -0.2, 1); return to.normalize();
  });
  const thick = new Float32Array(P.count);
  for (let n = 0; n < P.count; n++) { let sum = 0; for (let k = 0; k < 4; k++) { const w = W.getComponent(n, k); if (w > 0) sum += w * long(names[J.getComponent(n, k)]!, P.getY(n), P.getZ(n)); } thick[n] = authored ? authored.standing[n]! * DEEPER : sum; }
  // Short hair needs more locks to cover the same skin.
  const sums = new Float64Array(tris), a = new Vector3(), b = new Vector3(), c = new Vector3(), u = new Vector3(), v = new Vector3(); let all = 0;
  for (let t = 0; t < tris; t++) {
    const i = index.getX(t * 3), j = index.getX(t * 3 + 1), k = index.getX(t * 3 + 2); a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, j); c.fromBufferAttribute(P, k);
    const px = (Math.floor((((UV.getY(i) + UV.getY(j) + UV.getY(k)) / 3) % 1) * size) * size + Math.floor((((UV.getX(i) + UV.getX(j) + UV.getX(k)) / 3) % 1) * size)) * 4, light = picture[px + 1]!;
    const area = u.subVectors(b, a).cross(v.subVectors(c, a)).length();
    all += authored ? groomTriangleWeight(authored, i, j, k, area) : light < 105 ? 0 : area * (0.75 + 0.022 / (thick[i]! + 0.006)); sums[t] = all;
  }
  if (!(all > 0) || !Number.isFinite(all)) throw Error('No eligible coat roots');
  const deep = new Float32Array(OWN).fill(Infinity), clumps = new Float32Array(OWN), wetClumps = new Uint32Array(OWN);
  const spots = new Float32Array(OWN * 4), looks = new Uint32Array(OWN * 4), colours = new Uint32Array(OWN), normals = new Float32Array(OWN * 3), ways = new Float32Array(OWN * 3), weight = new Map<number, number>();
  for (let n = 0; n < OWN; n++) {
    // Steps of the golden ratio: any first part of the list covers the bear evenly, so fewer locks are always a whole coat.
    const at = ((n * 0.6180339887498949) % 1) * all, lo = groomFaceAt(sums, at);
    const e = Math.sqrt(hash(n, 1)), f = hash(n, 2), corner = [1 - e, e * (1 - f), e * f], ids = [0, 1, 2].map((k) => index.getX(lo * 3 + k)); weight.clear();
    let len = 0, tu = 0, tv = 0; a.set(0, 0, 0); b.set(0, 0, 0); u.set(0, 0, 0);
    ids.forEach((i, k) => { const w = corner[k]!; a.addScaledVector(c.fromBufferAttribute(P, i), w); b.addScaledVector(c.fromBufferAttribute(N, i), w); len += thick[i]! * w; tu += UV.getX(i) * w; tv += UV.getY(i) * w; for (let q = 0; q < 4; q++) { const s = W.getComponent(i, q) * w; if (s > 0) { const o = J.getComponent(i, q); weight.set(o, (weight.get(o) ?? 0) + s); } } });
    b.normalize(); const best = [...weight].sort((p, q) => q[1] - p[1]).slice(0, 4), whole = best.reduce((s, [, w]) => s + w, 0); while (best.length < 4) best.push([0, 0]);
    if (authored) {
      len = blendGroomDirection(authored, ids, corner, b, u);
      deep[n] = ids.reduce((sum, i, k) => sum + thick[i]! * corner[k]!, 0);
      clumps[n] = ids.reduce((sum, i, k) => sum + authored.clumping[i]! * corner[k]!, 0);
    } else {
      for (const [o, w] of best) u.addScaledVector(flow[o]!, w);
      u.addScaledVector(b, -u.dot(b)); if (u.lengthSq() < 0.02) u.set(0, -1, 0).addScaledVector(b, b.y); u.normalize();
      // Legacy procedural flow.
      v.crossVectors(b, u).multiplyScalar((hash(n, 3) - 0.5) * 0.5 + Math.sin(a.x * 31 + a.y * 23 + a.z * 27) * 0.2); u.add(v).normalize();
      const lift = (0.2 + 0.26 * hash(n, 4)) * (0.35 + 0.65 * smooth(0.007, 0.024, len));
      u.multiplyScalar(Math.cos(lift)).addScaledVector(b, Math.sin(lift));
      clumps[n] = 1;
    }
    len *= coatFiber(hash(n, 6), hash(n, 5)).lengthScale;
    spots.set([a.x, a.y, a.z, len], n * 4); normals.set([b.x, b.y, b.z], n * 3); u.toArray(ways, n * 3);
    looks[n * 4] = pack(best[0]![0], best[1]![0], best[2]![0], best[3]![0]); looks[n * 4 + 1] = pack(...(best.map(([, w]) => (w / whole) * 255) as [number, number, number, number]));
    // Cream, yellower where the coat is long and old, and each lock a little of its own.
    const px = (Math.min(size - 1, Math.floor((((tv % 1) + 1) % 1) * size)) * size + Math.min(size - 1, Math.floor((((tu % 1) + 1) % 1) * size))) * 4, old = Math.max(0, Math.min(1, smooth(0.02, 0.05, len) * 0.55 + 0.5 * Math.sin(a.x * 9 + a.z * 7 + 1) * Math.sin(a.y * 8 + a.z * 5) + (hash(n, 7) - 0.5) * 0.3));
    const shade = (0.95 + 0.06 * hash(n, 8)) * (0.75 + 0.25 * Math.min(1, picture[px + 1]! / 210)); colours[n] = pack((238 - 8 * old) * shade, (231 - 15 * old) * shade, (217 - 32 * old) * shade, 0);
  }
  // Tufts: the first locks are also the middles, and the others bend their tips towards one that is near. Some middles reach further than others, so
  // tufts are large and small, and the locks of one tuft have about one length and one tone. No two next to each other look the same.
  const wide = (m: number) => 0.55 + 0.9 * hash(m, 11) ** 2, CELL = 0.034, cells = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / CELL) + 64) * 65536 + (Math.floor(y / CELL) + 64) * 256 + Math.floor(z / CELL) + 64, MIDDLES = 2600;
  for (let n = 0; n < MIDDLES; n++) { const k = key(spots[n * 4]!, spots[n * 4 + 1]!, spots[n * 4 + 2]!), list = cells.get(k); if (list) list.push(n); else cells.set(k, [n]); }
  const own = spots.slice();
  for (let n = 0; n < OWN; n++) {
    const x = spots[n * 4]!, y = spots[n * 4 + 1]!, z = spots[n * 4 + 2]!, len = own[n * 4 + 3]!; let near = -1, far = CELL;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const m of cells.get(key(x + i * CELL, y + j * CELL, z + k * CELL)) ?? []) {
      const d = Math.hypot(spots[m * 4]! - x, spots[m * 4 + 1]! - y, spots[m * 4 + 2]! - z) / wide(m); if (d < far && normals[m * 3]! * normals[n * 3]! + normals[m * 3 + 1]! * normals[n * 3 + 1]! + normals[m * 3 + 2]! * normals[n * 3 + 2]! > 0.4) { far = d; near = m; }
    }
    u.fromArray(ways, n * 3); let edge = 0.35; const tuft = near < 0 ? n : near, lasts = 1 + (0.5 * hash(tuft, 12) - 0.27) * smooth(0.012, 0.03, len); spots[n * 4 + 3] = len * lasts;
    // Preserve the dry groom and derive a bounded additional attraction from
    // its existing clump centre. No new neighbourhood search or root sampling.
    if (near >= 0 && near !== n) {
      const draw = (0.3 + 0.45 * hash(near, 9)) * smooth(0.006, 0.024, len) * (0.45 + 0.55 * clumps[n]!); edge = Math.min(1, far / 0.017);
      v.set(spots[near * 4]! + ways[near * 3]! * len - x, spots[near * 4 + 1]! + ways[near * 3 + 1]! * len - y, spots[near * 4 + 2]! + ways[near * 3 + 2]! * len - z).divideScalar(len); u.lerp(v, draw); if (u.length() > 1.25) u.setLength(1.25);
    } else if (near === n) edge = 0;
    if (authored) { b.fromArray(normals, n * 3); u.addScaledVector(b, Math.max(0, 0.05 - u.dot(b))); if (u.length() > 1.25) u.setLength(1.25); }
    if (near >= 0 && near !== n && len > 1e-6) {
      const correction = wetClumpOffset(u, v, clumps[n]!);
      wetClumps[n] = pack(correction.x * 127, correction.y * 127, correction.z * 127, 0);
    }
    const tone = 0.955 + 0.075 * hash(tuft, 13); colours[n] = [0, 8, 16].reduce((c, at) => c | Math.min(255, Math.round(((colours[n]! >>> at) & 255) * tone)) << at, 0);
    const s = 100; looks[n * 4 + 2] = pack(normals[n * 3]! * 127, normals[n * 3 + 1]! * 127, normals[n * 3 + 2]! * 127, rootDepth(deep[n]!, spots[n * 4 + 3]!) * 3 * 127); looks[n * 4 + 3] = pack(u.x * s, u.y * s, u.z * s, 0); colours[n] = (colours[n]! & 0xffffff | (packFiberCoverage(edge, coatFiber(hash(n, 6), hash(n, 5)).guard) << 24)) >>> 0;
  }
  return { spots, looks, colours, thick, wetClumps };
}

// ---- What the graphics card keeps ----
/** Light on a lock: soft around its thin round shape, a gleam along it, and the low sun that shines through the tips. */
class Hair extends PhysicalLightingModel {
  private readonly along: Vec3;
  private readonly thin: Float;
  private readonly wet: Float;
  private readonly guard: Float;
  private readonly far: Float;
  constructor(along: Vec3, thin: Float, wet: Float, guard: Float, far: Float) {
    super();
    this.along = along;
    this.thin = thin;
    this.wet = wet;
    this.guard = guard;
    this.far = far;
  }
  override direct(light: object) {
    const { lightDirection, lightColor, reflectedLight } = light as { lightDirection: Vec3; lightColor: Vec3; reflectedLight: { directDiffuse: Vec3; directSpecular: Vec3 } };
    const facing = dot(normalView, lightDirection), soft = facing.add(0.22).div(1.22).clamp(0, 1).toVar();
    const tangent = normalize(this.along), rawHalf = lightDirection.add(positionViewDirection);
    const half = rawHalf.div(length(rawHalf).max(1e-6)), t = dot(tangent, half);
    const gleam = t.mul(t).oneMinus().max(0).sqrt().toVar();
    const azimuth = fiberAzimuthNode(dot(tangent, lightDirection), dot(tangent, positionViewDirection),
      dot(lightDirection, positionViewDirection), this.far);
    const through = dot(positionViewDirection, lightDirection).negate().clamp(0, 1), coat = diffuseColor.rgb;
    const c = FIBER_OPTICS;
    const dry = mix(c.dryUnder, c.dryGuard, this.guard), wet = mix(c.wetMinimum, c.wetMaximum, this.guard).mul(this.wet);
    const reflection = gleam.pow(mix(28, 48, this.guard)).mul(dry).mul(azimuth.reflection);
    const glint = gleam.pow(110).mul(wet).mul(azimuth.reflection);
    // Broad internal-path proxy and bounded direct-lobe reserve; not a normalized fibre BSDF.
    const internal = gleam.pow(12).mul(c.secondary).mul(azimuth.internal);
    const reserve = dry.add(wet).add(c.secondary).oneMinus();
    reflectedLight.directDiffuse.addAssign(lightColor.mul(coat).mul(soft.mul(1 / Math.PI)
      .add(through.pow(3).mul(this.thin).mul(0.55).mul(azimuth.transmission)).mul(reserve)));
    reflectedLight.directSpecular.addAssign(lightColor.mul(soft).mul(reflection.add(glint).add(internal)));
  }
}
/**
 * The last pass takes the light of the sky from places between near things. Between hairs that is worked out here already, and there it would only see
 * blots, so hair and the skin below it leave most of their share out of that.
 */
class Under extends MeshStandardNodeMaterial {
  override setupLighting(builder: NodeBuilder) { const light = super.setupLighting(builder) as unknown as Vec3; return Fn(() => { const c = vec3(light).toVar(); skyShine.assign(skyShine.mul(0.15) as Float); return c; })() as never; }
}
class Pelt extends Under { model!: () => Hair; override setupLightingModel() { return this.model() as never; } }

function make(coat: Coat) {
  const two = (data: Float32Array | Uint32Array, wide: number, type: string) => { const a = new StorageBufferAttribute(data, wide), get = () => storage(a, type as 'vec4') as unknown as { element(n: Node): Vec4; toReadOnly(): { element(n: Node): Vec4 } }; return { write: get(), read: get().toReadOnly() }; };
  const spots = two(coat.spots, 4, 'vec4'), looks = two(coat.looks, 4, 'uvec4'), colours = two(coat.colours, 1, 'uint'), wetClumps = two(coat.wetClumps, 1, 'uint'), root = two(new Float32Array(ROOM * 4), 4, 'vec4'), face = two(new Float32Array(ROOM * 4), 4, 'vec4'), tip = two(new Float32Array(ROOM * 4), 4, 'vec4'), sway = two(new Float32Array(ROOM * 4), 4, 'vec4'), pull = two(new Float32Array(ROOM * 4), 4, 'vec4');
  const rows = Array.from({ length: BEARS * BONES * 3 }, () => new Vector4()), bones = uniformArray<'vec4'>(rows, 'vec4');
  /** For each bear: its first number in this pass, its place in the lists, how wet it is, and its size. Then what its fur feels, and the wind. */
  const parts = Array.from({ length: BEARS }, () => new Vector4(1e9, 0, 0, 1)), feels = Array.from({ length: BEARS }, () => new Vector4()), part = uniformArray<'vec4'>(parts, 'vec4'), feel = uniformArray<'vec4'>(feels, 'vec4');
  /** Where a scarf presses the fur down: its middle and half its width, less than 0 without one, and then the line through it. */
  const scarves = Array.from({ length: BEARS * 2 }, () => new Vector4(0, 0, 0, -1)), wraps = uniformArray<'vec4'>(scarves, 'vec4');
  // Per slot: retained prefix, authored waterline, retained powder, explicit coat weather flag.
  const histories = Array.from({ length: BEARS }, () => new Vector4()), history = uniformArray<'vec4'>(histories, 'vec4');
  // Body capsules in the same root-local space as the skinned lock. Two
  // vec4 records per proxy; a nonpositive radius disables an unused entry.
  const capsules = Array.from({ length: BEARS * FUR_CAPSULES * 2 }, () => new Vector4()), body = uniformArray<'vec4'>(capsules, 'vec4');
  const elapsed = uniform(0), time = inPicture(0);

  const kernel = Fn(() => {
    const me = uint(0).toVar(); for (let k = 1; k < BEARS; k++) If(instanceIndex.greaterThanEqual(uint(part.element(k).x)), () => { me.assign(uint(k)); });
    // Startup warm-up can run before any animal has supplied a valid range.
    If(instanceIndex.greaterThanEqual(uint(part.element(me).x)), () => {
    const own = part.element(me).toVar(), lock = instanceIndex.sub(uint(own.x)).toVar(), at = lock.add(uint(own.y)).toVar(), spot = spots.read.element(lock).toVar(), look = looks.read.element(lock).toVar() as unknown as Node<'uvec4'>;
    // The way of the skin at this place, mixed from four bones.
    const which = four(look.x).mul(255).add(0.5), much = four(look.y).toVar(), sum = [0, 1, 2].map(() => vec4(0).toVar());
    for (const [n, c] of (['x', 'y', 'z', 'w'] as const).entries()) { const b = uint(me.mul(BONES).add(uint(floor(which[c])))).mul(3).toVar(); void n; sum.forEach((s, r) => s.addAssign(bones.element(b.add(r)).mul(much[c]))); }
    const turned = (p: Vec3, w: number) => vec3(...(sum.map((s) => dot(s, vec4(p, w))) as [Float, Float, Float])) as Vec3;
    const out = normalize(turned(signed(look.z).xyz as Vec3, 0)).toVar(), rest = turned(signed(look.w).xyz.mul(1.27) as Vec3, 0).div(own.w).toVar(), long = spot.w.mul(own.w), base = turned(spot.xyz as Vec3, 1).sub(out.mul(long).mul(signed(look.z).w.div(3))).toVar();
    const wrap = wraps.element(me.mul(2)).toVar(), beside = base.sub(wrap.xyz).toVar(), pressed = wrap.w.mul(1.2).sub(dot(beside, wraps.element(me.mul(2).add(1)).xyz).abs()).div(0.03).clamp(0, 1).mul(smoothstep(0.42, 0.36, length(beside)));
    // Above the windscreen the air tears at the fur, in waves that run over the back.
    const push = feel.element(me).toVar(), high = smoothstep(0.75, 1.5, base.y), wild = fract(float(lock).mul(0.618)).toVar(), run = time.mul(17).add(base.y.mul(9)).add(base.z.mul(6)).add(wild.mul(1.8));
    const goal = push.xyz.add(vec3(0, -0.14, 0)).add(vec3(sin(run).mul(0.24), cos(run.mul(1.37)).mul(0.14), push.w.negate()).mul(push.w).mul(high.mul(0.85).add(0.15))).toVar();
    const memory = history.element(me).toVar();
    // The shell coat supplies wetness in authored model coordinates. Preserve the
    // old ride/spray approximation for callers that do not supply that history.
    const damp = own.z.mul(mix(smoothstep(1.05, 0.25, base.y.add(sin(base.x.mul(23)).mul(0.08))),
      smoothstep(memory.y.sub(0.05), memory.y.add(0.06), spot.y).oneMinus(), memory.w)).clamp(0, 1).toVar();
    const powder = memory.z.mul(smoothstep(0.25, 0.8, out.y)).mul(damp.oneMinus()).clamp(0, 1);
    // Retained snow and liquid reduce the forcing on the lock, not its root motion.
    goal.mulAssign(damp.mul(0.45).oneMinus().mul(powder.mul(0.25).oneMinus()));
    // New or reactivated locks must not sample a previous animal's storage.
    // Keep motion for the shared prefix during LOD changes; newly visible locks
    // begin from rest even if their storage contains an earlier frame.
    const prior = vec3(0).toVar(), v0 = vec3(0).toVar();
    If(lock.lessThan(uint(memory.x)), () => { prior.assign(sway.write.element(at).xyz); v0.assign(pull.write.element(at).xyz); });
    const step = wetSpringNode(elapsed, damp);
    const s0 = prior.sub(goal).toVar(), s1 = s0.mul(step.x).add(v0.mul(step.y)).add(goal).toVar();
    sway.write.element(at).assign(vec4(s1, 0)); pull.write.element(at).assign(vec4(s0.mul(step.z).add(v0.mul(step.w)), 0));
    // A lock keeps its length and never goes into the skin.
    // Immutable rest-space offset, transported by the same four-bone frame.
    // No reads of neighbouring writable spring state, hence no GPU data race.
    const adhesion = turned(signed(wetClumps.read.element(lock)).xyz as Vec3, 0).div(own.w);
    const way = rest.add(s1.mul(mix(0.7, 1.1, wild))).add(adhesion.mul(damp)).toVar();
    // Water adhesion reduces outward loft while preserving the authored root
    // and the subsequent length constraint. This is not inter-strand collision.
    way.subAssign(out.mul(dot(way, out).max(0)).mul(damp).mul(0.45));
    way.addAssign(out.mul(max(float(0.2).sub(dot(way, out)), 0))); way.assign(normalize(way).mul(length(rest).clamp(0.6, 1.25)));
    const loft = long.mul(pressed.mul(0.8).oneMinus()).toVar();
    // Same quadratic centreline as the vertex graph. Constrain its entire
    // control hull, not just its end, without changing the anchored root.
    const control = out.add(way).mul(loft.mul(0.31)), end = way.mul(loft);
    const contact = float(1).toVar();
    Loop(FUR_CAPSULES, ({ i }) => {
      const index = me.mul(uint(FUR_CAPSULES)).add(uint(i)).mul(uint(2));
      const a = body.element(index), b = body.element(index.add(uint(1)));
      contact.assign(contact.min(furContactScaleNode(base, control, end, a.xyz, b.xyz, a.w, own.w.mul(0.002))));
    });
    root.write.element(at).assign(vec4(base, loft.mul(contact))); face.write.element(at).assign(vec4(out, wild)); tip.write.element(at).assign(vec4(way, damp));
    });
  })() as unknown as Node;

  // ---- Drawing ----
  const own = (name: 'at' | 'count' | 'wide' | 'fine') => uniform(0).onObjectUpdate(((f: { object: Object3D }) => (f.object.userData as Record<string, number>)[name]!) as never) as unknown as Float;
  const from = own('at'), count = own('count'), wide = own('wide'), fine = own('fine'), m = new Pelt({ roughness: 0.9, metalness: 0 }); m.name = 'fur';
  const place = attribute<'vec3'>('position', 'vec3'), lock = attribute<'float'>('guideIndex', 'float'), child = place.z, t = place.y, id = uint(lock.add(from).add(0.5)), here = root.read.element(id), skin = face.read.element(id), end = tip.read.element(id);
  const look = four(colours.read.element(uint(lock.add(0.5))));
  const vWay = varying(vec3(0), 'v_way') as unknown as Vec3, vCoat = varying(vec4(0), 'v_coat') as unknown as Vec4, vMore = varying(vec4(0), 'v_more') as unknown as Vec4;
  const vGuard = varying(float(0), 'v_guard') as unknown as Float;
  m.positionNode = Fn(() => {
    const p = here.toVar(), n = skin.toVar(), w = end.toVar(), c = look.toVar(), grow = smoothstep(count, count.mul(0.8), lock).toVar(), len = p.w.mul(grow).toVar();
    // A curve that leaves the skin steeply and then lies down.
    const childLength = float(1).sub(child.abs().mul(0.10).add(child.mul(0.035))).toVar();
    const fibreLen = len.mul(childLength), a = n.xyz.mul(0.5).add(w.xyz.mul(0.5)).mul(fibreLen).mul(0.62).toVar(), b = w.xyz.mul(fibreLen).toVar(), k = t.oneMinus(), mid = a.mul(k.mul(t).mul(2)).add(b.mul(t.mul(t))), along = normalize(a.mul(k.sub(t)).mul(2).add(b.mul(t).mul(2)).add(n.xyz.mul(1e-4))).toVar();
    const q = p.xyz.add(mid).toVar(), eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz.sub(q).toVar();
    // At axial views the ribbon width must tend to zero, not flip to an arbitrary axis.
    const side = cross(along, eye.div(length(eye).max(1e-6))).toVar(), aside = side.div(length(side).max(0.04)).toVar();
    const code = floor(c.w.mul(255).add(0.5)), guard = floor(code.div(128)), edge = code.sub(guard.mul(128)).div(127);
    // Never much thinner than a point of the picture, or it would flicker.
    const size = max(mix(mix(0.0009, 0.0018, smoothstep(0.012, 0.04, p.w)), 0.0026, smoothstep(0.03, 0.08, p.w)).mul(mix(0.7, 1.3, n.w)).mul(wide).mul(w.w.mul(0.35).oneMinus()), length(eye).mul(0.00036)).mul(grow), taper = mix(1.1, 0.34, smoothstep(0.1, 0.8, t));
    // Stable separation in the posed guide frame, not the camera-facing frame.
    // Wet children gather towards their shared guide. Bound spread by loft so
    // a contact-compressed guide cannot emit a full-size child fan.
    const transverse = cross(n.xyz, w.xyz).toVar();
    const spread = size.min(len.mul(0.15)).mul(0.60).mul(w.w.mul(0.65).oneMinus());
    const offset = transverse.div(length(transverse).max(0.04)).mul(child).mul(spread).mul(mix(0.65, 1, t));
    const width = mix(1, mix(0.43, 0.26, child.abs()), fine);
    vWay.assign(transformNormalToView(along)); vCoat.assign(vec4(c.xyz.mul(c.xyz), edge)); vGuard.assign(guard); vMore.assign(vec4(place.x, mix(t.max(0.75), t, smoothstep(0.012, 0.045, p.w)), fract(n.w.add(child.mul(0.173))), w.w));
    normalLocal.assign(normalize(n.xyz.add(aside.mul(place.x).mul(0.12)).add(w.xyz.mul(0.1))));
    return q.add(offset).add(aside.mul(place.x).mul(size).mul(taper).mul(mix(0.88, 1.12, guard)).mul(width));
  })();
  // From close by a lock shows the hairs that it is made of.
  const side = vMore.x, footprint = fwidth(side), far = smoothstep(0.25, 1.1, footprint), strands = sin(side.mul(7.5).add(vMore.z.mul(40))).mul(0.17).mul(far.oneMinus()).mul(fine.oneMinus()).add(1), up = vMore.y, wild = vMore.z, damp = vMore.w;
  // Little light gets down to the roots, and between the clumps it is darker than on them. Wet hair lies flat and lets light through, so its roots are hardly darker. No two locks are quite alike.
  const depth = mix(smoothstep(0, 0.85, up).mul(0.36).add(0.64), 0.88, damp.mul(0.8)), gap = vCoat.w.mul(up.mul(0.5).oneMinus()).mul(0.2).oneMinus(), hairs = wild.mul(0.06).add(0.97);
  m.colorNode = vCoat.xyz.mul(depth.mul(gap).mul(hairs).mul(strands)).mul(mix(vec3(1), vec3(...SOAKED), damp));
  m.roughnessNode = mix(float(0.92), 0.5, damp);
  m.model = () => new Hair(vWay, smoothstep(0.25, 1, up).mul(damp.mul(0.6).oneMinus()) as Float, damp as Float, vGuard, far as Float);
  return { kernel: computeKernel(kernel, [GROUP]) as ComputeNode, material: m as Material, rows, parts, feels, scarves, histories, capsules, elapsed, time };
}

let shared: (ReturnType<typeof make> & Coat) | null = null;
const skins = new Map<string, Material>(), belows = new WeakMap<BufferGeometry, BufferGeometry>(), taken: (Fur | null)[] = Array.from({ length: BEARS }, () => null);

/** What water does to the colour of hair, and of the skin that shows between its locks: both, or the wet locks would lie on dry skin as dark dots. */
const SOAKED = [0.7, 0.68, 0.635] as const;
/** How wet the skin is, and up to which height of the model. */
const soaked = uniform(new Vector4()).onObjectUpdate((({ object }: { object: Object3D }) => object.userData.soaked as Vector4) as never) as unknown as Vec4;
/** The skin below the fur: a little thinner, as the model is as wide as the fur should be, and in the shade of the hair. */
function under(from: MeshStandardMaterial): Material {
  let m = skins.get(from.uuid) as MeshStandardNodeMaterial | undefined; if (m) return m;
  m = new Under({ map: from.map, normalMap: from.normalMap, aoMap: from.aoMap, roughnessMap: from.roughnessMap, metalnessMap: from.metalnessMap, roughness: from.roughness, metalness: from.metalness }); m.name = 'bear below its fur'; m.envMapIntensity = 0.7;
  const thick = attribute<'float'>('thick', 'float'), v = varying(smoothstep(0.004, 0.02, thick)); m.positionNode = positionLocal.sub(normalLocal.mul(thick).mul(SUNK));
  const damp = varying(soaked.x.mul(smoothstep(soaked.y.sub(0.05), soaked.y.add(0.06), positionGeometry.y).oneMinus())).clamp(0, 1).mul(v);
  m.colorNode = texture(from.map!).rgb.mul(mix(vec3(1), mix(vec3(0.78, 0.71, 0.6), vec3(0.93, 0.89, 0.82), damp), v)).mul(mix(vec3(1), vec3(...SOAKED), damp)); skins.set(from.uuid, m); return m;
}

/** The fur of one bear. `root` is what the model stands in. */
export class Fur {
  readonly mesh: Mesh<ReturnType<typeof guideFibreGeometry>>;
  fibres = 0; private fine = false;
  readonly mine: boolean; private readonly skin: SkinnedMesh; private readonly root: Object3D; private readonly size: number;
  slot = -1; count = 0; wet = 0.15; /** Metres from the eye within which the locks are drawn. */ reach = 160;
  /** Over snow the fur stays dry. */ dry = false;
  /** A scarf: the bone it hangs on, its middle in the space of that bone, which is also the line through it, and half its width in metres. */ scarf: { on: Object3D; at: Vector3; half: number } | null = null;
  private readonly history = new FurLockHistory();
  private bodyContact: BearBody | null = null;
  private coatWeather: { line: number; snow: number } | null = null;
  private readonly soaked = new Vector4();
  /** Optional shared coat state, in authored model coordinates. No gameplay writes. */
  setCoatWeather(wet: number, line: number, snow: number) {
    if (![wet, line, snow].every(Number.isFinite)) return;
    this.wet = Math.max(0, Math.min(1, wet));
    const state = this.coatWeather ??= { line: 0, snow: 0 };
    state.line = line; this.soaked.set(this.wet, line, 0, 0); state.snow = Math.max(0, Math.min(1, snow));
  }
  private readonly was = new Vector3(); private readonly speed = new Vector3(); private readonly push = new Vector3(); private wind = 0; private fresh = true;

  /** The skin below the locks, when the bear has another skin for when they are not drawn. */ readonly below: SkinnedMesh | null = null;
  /** `beside`: the bear has a coat of layers too, which hides while these locks are drawn (see `Coat`), so its own skin stays as it is. */
  constructor(root: Object3D, skin: SkinnedMesh, size: number, mine: boolean, beside = false) {
    this.root = root; this.skin = skin; this.size = size; this.mine = mine;
    shared ??= (() => { const coat = groom(skin); return { ...coat, ...make(coat) }; })();
    const g = guideFibreGeometry(mine ? OWN : OTHER, mine);
    this.mesh = new Mesh(g, shared.material); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.userData = { at: 0, count: 1, wide: 1, fine: 0 }; root.add(this.mesh);
    // One shape below the fur for all bears, so that its lighter forms are made once.
    const old = skin.geometry; let below = belows.get(old); if (!below) { below = new BufferGeometry(); for (const [name, a] of Object.entries(old.attributes)) below.setAttribute(name, a); below.setAttribute('thick', new BufferAttribute(shared.thick, 1)); below.setIndex(old.index); below.boundingSphere = old.boundingSphere; belows.set(old, below); }
    const bare = under(skin.material as MeshStandardMaterial);
    if (beside) { const o = this.below = new SkinnedMesh(below, bare); o.name = 'bare'; o.bind(skin.skeleton, skin.bindMatrix); o.frustumCulled = false; o.receiveShadow = true; skin.parent!.add(o); }
    else { skin.geometry = below; skin.material = bare; }
    (this.below ?? skin).userData.soaked = this.soaked;
  }

  /** What the fur feels: the wind of the ride, and every push that the boat gets. */
  feel(seconds: number) {
    if (this.slot < 0) { this.slot = this.mine && !taken[0] ? 0 : taken.findIndex((f, n) => n > 0 && !f); if (this.slot >= 0) taken[this.slot] = this; }
    const { root } = this, now = here.setFromMatrixPosition(root.matrixWorld);
    if (this.fresh || now.distanceTo(this.was) > 6) { this.fresh = false; this.speed.set(0, 0, 0); this.push.set(0, 0, 0); this.wind = 0; this.history.reset(); this.was.copy(now); return; }
    if (seconds <= 0) return;
    const v = moved.subVectors(now, this.was).divideScalar(seconds), soft = 1 - Math.exp(-seconds * 14), back = turn.setFromRotationMatrix(root.matrixWorld).invert(); this.was.copy(now);
    // Pushed one way, the hair goes the other way.
    const jolt = shove.subVectors(v, this.speed).multiplyScalar(soft / seconds); this.speed.addScaledVector(jolt, seconds); jolt.applyQuaternion(back).multiplyScalar(-0.014).clampLength(0, 0.9); this.push.lerp(jolt, 1 - Math.exp(-seconds * 20));
    this.wind = Math.min(1, this.speed.length() / 30); if (!this.coatWeather) this.wet += ((this.dry ? 0.04 : 0.2 + 0.75 * this.wind) - this.wet) * (1 - Math.exp(-seconds * 0.12));
  }
  /** Writes down where the bones are, seen from the root, and how many locks this distance asks for. */
  lay(from: number, eye: Vector3): number {
    const { mesh, skin, slot } = this, s = shared!, far = here.setFromMatrixPosition(this.root.matrixWorld).distanceTo(eye);
    this.count = Math.min(locks(far, this.mine), slot === 0 ? OWN : OTHER); mesh.visible = slot >= 0 && far < this.reach; if (this.below) this.below.visible = mesh.visible; if (!mesh.visible) { this.history.reset(); this.fine = false; this.fibres = drawGuideFibres(mesh.geometry, 0, this.mine, false); return 0; } this.root.updateWorldMatrix(true, true);
    // Fewer locks are wider ones.
    const at = slot === 0 ? 0 : OWN + OTHER * (slot - 1); mesh.userData.at = at; mesh.userData.count = this.count; mesh.userData.wide = Math.min(5, (OWN / this.count) ** 0.45); this.fine = fineFibres(far, this.fine, FUR.fine, this.mine); mesh.userData.fine = Number(this.fine); this.fibres = drawGuideFibres(mesh.geometry, this.count, this.mine, this.fine);
    s.parts[slot]!.set(from, at, this.wet, this.size); s.feels[slot]!.set(this.push.x, this.push.y, this.push.z, this.wind);
    s.histories[slot]!.set(this.history.prepare(this.count), this.coatWeather?.line ?? 0, this.coatWeather?.snow ?? 0, this.coatWeather ? 1 : 0);
    const { bones, boneInverses } = skin.skeleton, { scarf } = this, middle = s.scarves[slot * 2]!, line = s.scarves[slot * 2 + 1]!; base.copy(this.root.matrixWorld).invert(); middle.w = -1;
    if (scarf) { moved.copy(scarf.at).applyMatrix4(scarf.on.matrixWorld).applyMatrix4(base); shove.setFromMatrixPosition(scarf.on.matrixWorld).applyMatrix4(base).sub(moved).normalize(); middle.set(moved.x, moved.y, moved.z, scarf.half); line.set(shove.x, shove.y, shove.z, 0); }
    // The existing visual body proxies follow the current skeleton, after
    // pose and world transforms. No new gameplay colliders are created.
    const first = slot * FUR_CAPSULES * 2;
    for (let i = 0; i < FUR_CAPSULES * 2; i++) s.capsules[first + i]!.set(0, 0, 0, 0);
    if (FUR.contact && this.root.getObjectByName('chest')) {
      const body = this.bodyContact ??= new BearBody(this.root);
      body.update();
      for (let i = 0; i < Math.min(FUR_CAPSULES, body.limbs.length); i++) {
        const limb = body.limbs[i]!;
        // Existing proxy radii are defined in the authored model's metres.
        moved.copy(limb.a).applyMatrix4(base); shove.copy(limb.b).applyMatrix4(base);
        s.capsules[first + i * 2]!.set(moved.x, moved.y, moved.z, limb.radius * this.size);
        s.capsules[first + i * 2 + 1]!.set(shove.x, shove.y, shove.z, 0);
      }
    }
    bones.forEach((b, n) => { one.multiplyMatrices(base, b.matrixWorld).multiply(boneInverses[n]!).multiply(skin.bindMatrix); const e = one.elements; for (let r = 0; r < 3; r++) s.rows[(slot * BONES + n) * 3 + r]!.set(e[r]!, e[r + 4]!, e[r + 8]!, e[r + 12]!); });
    return this.count;
  }
  dispose() { if (this.slot >= 0) taken[this.slot] = null; this.history.reset(); this.slot = -1; this.mesh.geometry.dispose(); }
}
const here = new Vector3(), moved = new Vector3(), shove = new Vector3(), turn = new Quaternion(), base = new Matrix4(), one = new Matrix4();

/** The exact way of a damped spring over this time, so the fur does not depend on how many pictures there are: place from place and speed, then speed from both. */
export function swing(seconds: number): [number, number, number, number] {
  return wetSpring(seconds, 0);
}
/** Locks that a bear wears at this distance, in whole groups of the compute pass. */
export const locks = (far: number, mine: boolean) => Math.max(8, Math.round(((mine ? OWN : OTHER) * Math.min(1, ((mine ? 5 : 9) / Math.max(1, far)) ** 1.15)) / GROUP)) * GROUP;

/** Before each picture: moves the fur of all bears in one pass. */
export function comb(renderer: WebGPURenderer, camera: PerspectiveCamera, time: number, seconds: number) {
  const eye = camera.position; if (!shared) return; const { elapsed, parts } = shared;
  elapsed.value = Math.max(0, Math.min(0.1, seconds)); shared.time.value = time % 1000;
  let all = 0; FUR.cost.bears = 0; FUR.cost.fibres = 0; for (let k = 0; k < BEARS; k++) { const f = taken[k], from = all, n = f ? f.lay(from, eye) : 0; if (n) { FUR.cost.bears++; FUR.cost.fibres += f!.fibres; } else parts[k]!.x = 1e9; all += n; }
  FUR.cost.locks = all; if (all) renderer.compute(shared.kernel, all);
}

/** Builds the pass while the race loads, so that the first picture need not wait for it. */
export function warm(renderer: WebGPURenderer) { if (shared) renderer.compute(shared.kernel, GROUP); }
