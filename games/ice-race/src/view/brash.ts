/**
 * Loose ice on the water: thousands of broken pieces that drift, knock against each other, make way for boats and for the ship and close again
 * behind them. The graphics card moves them (compute). They follow the picture only, never the rules. With WebGL 2 there are fewer, and they do
 * not feel each other: it has no way for one piece to look up its neighbours. Everything else is the same there.
 */
import { BufferAttribute, BufferGeometry, Color, DataTexture, DataUtils, DoubleSide, FloatType, Frustum, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, RGBAFormat, Vector4, type Camera, type Object3D, type PerspectiveCamera, type Vector3 } from 'three';
import { IndirectStorageBufferAttribute, MeshStandardNodeMaterial, type ComputeNode, type Node, type StorageBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import {
  abs, atomicAdd, atomicExchange, atomicStore, cameraPosition, cameraViewMatrix, cos, dot, exp, float, Fn, If, instanceIndex, instancedArray, int, ivec2, length, Loop, max, min, mix, normalize, normalLocal, normalView, normalWorldGeometry, positionViewDirection, positionWorld,
  pow, select, sign, sin, smoothstep, sqrt, storage, texture, textureLoad, uint, uniform, uniformArray, varying, vec2, vec3, vec4, vertexIndex,
} from 'three/tsl';
import { SHIP } from '../sim/passage.ts';
import { onRamp, RAMP, type Course, type Obstacle } from '../sim/track.ts';
import { turning } from '../sim/wake.ts';
import { breathe } from './breathe.ts';
import { clouds } from './frozen.ts';
import { chunk, pancake, plate, smooth, value } from './ice-shapes.ts';
import { NOW } from './light.ts';
import { NOISE } from './noise.ts';
import type { Ground, Traffic } from './setting.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>; type Uint = Node<'uint'>;

// ---- The ship and the water around it, also for the wash and the fog ----

/** Where the ship is (x, z) and where it heads, and how hard its screws turn: 1 under way, less when it lies still. */
export const SHIP_AT = new Vector4(0, 0, 1, 0);
const shipAt = uniform(SHIP_AT), power = uniform(1);
export const SAILING = { at: shipAt as unknown as Vec4, power: power as unknown as Float };
/** How hard the screws turn at a tick. The ship waits for the start, and stops in the ice at the end of its way. */
export const powerAt = (tick: number) => turning(tick / 60, SHIP.travel / SHIP.pace);
/** Notes where the ship is now. */
export function sail(ship: Obstacle, tick: number) { SHIP_AT.set(ship.x, ship.z, ship.ax, ship.az); power.value = powerAt(tick); }
/** Half the width of the ship at the water, `along` metres ahead of its middle: straight sides, a round bow. */
export const beam = (along: number) => (Math.abs(along) > SHIP.long ? 0 : SHIP.wide * Math.pow(Math.max(0, 1 - Math.max(0, (along - BOW.from) / (SHIP.long - BOW.from)) ** 2), BOW.round));
export const BOW = { from: 20, round: 0.62 } as const;
/** A place as seen from the ship: metres ahead of its middle and to its right. */
export const fromShip = (p: Vec2) => { const d = p.sub(SAILING.at.xy), a = SAILING.at.zw; return vec2(d.dot(a), d.y.mul(a.x).sub(d.x.mul(a.y))) as Vec2; };
/** The same as `beam`. */
export const beamOf = (along: Float) => pow(max(pow(max(along.sub(BOW.from).div(SHIP.long - BOW.from), 0), 2).oneMinus(), 1e-4), BOW.round).mul(SHIP.wide) as Float;
/** Metres to the hull (x, below zero inside), and the way out of it in the frame of the ship (y ahead, z to the right). */
export const hull = (q: Vec2) => {
  const a = q.x, c = abs(q.y), lean = beamOf(a.add(0.5) as Float).sub(beamOf(a.sub(0.5) as Float)).toVar(), l = sqrt(lean.mul(lean).add(1)).toVar();
  const beside = c.sub(beamOf(a)).div(l).toVar(), ends = abs(a).sub(SHIP.long).toVar(), side = select(ends.greaterThan(beside), vec3(ends, sign(a), 0), vec3(beside, lean.negate().div(l), sign(q.y).div(l)));
  return side as Vec3;
};

/** The open water as a picture: R metres to anything that stands still, below zero in the ice; GB the way out, along x and z; A metres to the banks only. */
export interface Fairway { map: DataTexture; x: number; z: number; w: number; h: number; /** For the tests. */ room(x: number, z: number): number }
const LAND = { x: -188, z: -152, w: 376, h: 296 } as const;
export const DEEP = 24;
/** The noise picture as heights, as the world uses it for the edge of the ice. */
function edgeNoise(x: number, z: number) {
  const { data, width: size } = NOISE.image as unknown as { data: Uint8Array; width: number }, at = (a: number) => (((a * 0.06) % 1) + 1) % 1 * size, u = at(x), v = at(z), i = Math.floor(u) % size, j = Math.floor(v) % size, a = u - Math.floor(u), b = v - Math.floor(v), k = (i + 1) % size, l = (j + 1) % size;
  return ((data[(j * size + i) * 4]! * (1 - a) + data[(j * size + k) * 4]! * a) * (1 - b) + (data[(l * size + i) * 4]! * (1 - a) + data[(l * size + k) * 4]! * a) * b) / 255;
}
const maps = new WeakMap<Course, Promise<Fairway>>();
/** Made once for each course. */
export function fairway(course: Course) { let m = maps.get(course); if (!m) maps.set(course, m = survey(course)); return m; }
async function survey(course: Course): Promise<Fairway> {
  const { x, z, w, h } = LAND, all = new Float32Array(w * h), banks = new Float32Array(w * h), data = new Uint16Array(w * h * 4), half = DataUtils.toHalfFloat;
  for (let j = 0, n = 0; j < h; j++, await breathe()) for (let i = 0; i < w; i++, n++) {
    const px = x + i + 0.5, pz = z + j + 0.5, spot = course.nearest(px, pz);
    let d = banks[n] = Math.max(-DEEP, Math.min(DEEP, course.bank(spot.s, spot.side).edge - spot.far - (edgeNoise(px, pz) - 0.5) * 1.6));
    if (d > -1) {
      for (const o of course.GROWLERS) d = Math.min(d, Math.hypot(o.x - px, o.z - pz) - o.radius);
      for (const r of course.RAMPS) { const { along, across } = onRamp(r, px, pz), a = Math.abs(along) - RAMP.half, b = Math.abs(across) - RAMP.wide; d = Math.min(d, Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b))); }
    }
    all[n] = d;
  }
  for (let j = 0, n = 0; j < h; j++) for (let i = 0; i < w; i++, n++) {
    const at = (a: number, b: number) => all[Math.max(0, Math.min(h - 1, b)) * w + Math.max(0, Math.min(w - 1, a))]!, gx = at(i + 1, j) - at(i - 1, j), gz = at(i, j + 1) - at(i, j - 1), l = Math.hypot(gx, gz) || 1;
    data[n * 4] = half(all[n]!); data[n * 4 + 1] = half(gx / l); data[n * 4 + 2] = half(gz / l); data[n * 4 + 3] = half(banks[n]!);
  }
  const map = new DataTexture(data, w, h, RGBAFormat, HalfFloatType); map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true;
  return { map, x, z, w, h, room: (a, b) => all[Math.max(0, Math.min(h - 1, Math.floor(b - z))) * w + Math.max(0, Math.min(w - 1, Math.floor(a - x)))]! };
}
/** Reads the map at a place in the world; outside it is all ice. */
export const fairwayAt = ({ map, x, z, w, h }: Fairway, p: Vec2) => texture(map, p.sub(vec2(x, z)).div(vec2(w, h))).level(float(0)) as unknown as Vec4;

// ---- Where the pieces belong ----

/** How many there are. */
export const PIECES = { webgpu: 32_000, webgl2: 12_000 } as const;
/** Each piece keeps to the water it belongs to: x and z of its place, how wide it is, and its kind plus a number of its own from 0 to 1. */
const SMALLEST = 0.15, LARGEST = 1.6;
/** The shapes, from flat to thick; the last two are lumps. */
const KINDS = 7, LUMPS = 5;

/** How far apart two pieces keep, as a share of half their widths. */
const TIGHT = 0.92;
/**
 * Lays out the ice: along the banks, in the track of the ship, ahead of its bow and beside its hull it lies close; where one races there is little of it, and that is small.
 * The pieces come in an order in which any first part of them shows all of it.
 */
export function scatter(course: Course, water: Fairway, count: number): Float32Array {
  let seed = 4711; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, { LENGTH, pointAt, bank, slushFrom } = course, ship = SHIP.part * LENGTH, stern = ship - SHIP.long, bow = ship + SHIP.long;
  type Spot = readonly [number, number];
  const zones: { share: number; most: number; steep: number; place(): Spot | null }[] = [
    // Along the banks, in heaps that the wind has driven together.
    { share: 0.43, most: 1.25, steep: 1.7, place: () => { const s = random() * LENGTH, side = random() < 0.5 ? 1 : -1, much = value(s * 0.06, side * 9, 61) * 0.6 + value(s * 0.19, side * 5, 62) * 0.4; if (random() > 0.12 + smooth(0.3, 0.68, much)) return null; const { edge } = bank(s, side), from = slushFrom(edge) - 1.2; return [s, side * (edge - (edge - from) * random() ** 1.35)]; } },
    // Loose streaks along the wind and the current where one races.
    { share: 0.09, most: 0.45, steep: 2.3, place: () => { const s = random() * LENGTH, k = random() * 2 - 1, side = k < 0 ? -1 : 1, off = k * (slushFrom(bank(s, side).edge) - 1); return random() < smooth(0.5, 0.8, value(s * 0.045, off * 0.33 + 20, 63)) + 0.04 ? [s, off] : null; } },
    // The track, thinner the longer ago it was broken. It goes on under the ship, for what comes out behind it.
    { share: 0.25, most: 0.95, steep: 1.6, place: () => { const s = -26 + random() * (stern + SHIP.travel + 30), wide = 9.6 + value(s * 0.09, 3, 64) * 2 - 1; return random() < 0.16 + 0.84 * smooth(4, 52, s) ? [s, (random() * 2 - 1) * wide] : null; } },
    // Ahead: ice that has just cracked, in large plates.
    { share: 0.17, most: LARGEST, steep: 1.15, place: () => { const s = bow - 26 + random() * (SHIP.travel + 50), k = random() * 2 - 1, far = bow + SHIP.travel + 24 - s; return random() < smooth(0, 16, far) ? [s, k * (11.5 + 2 * value(s * 0.2, 8, 65))] : null; } },
    // What the hull has pushed aside.
    { share: 0.06, most: 0.7, steep: 1.8, place: () => { const s = stern + random() * (2 * SHIP.long + SHIP.travel - 6), side = random() < 0.5 ? 1 : -1; return [s, side * (SHIP.wide + 0.3 + random() ** 1.6 * 3)]; } },
  ];
  const CELL = 1.6, grid = new Map<number, number[]>(), made: number[] = [], key = (x: number, z: number) => Math.floor((x + 500) / CELL) * 4096 + Math.floor((z + 500) / CELL);
  const free = (x: number, z: number, size: number) => {
    if (water.room(x, z) < size * 0.5 + 0.1) return false;
    const i = Math.floor((x + 500) / CELL), j = Math.floor((z + 500) / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const n of grid.get((i + a) * 4096 + j + b) ?? []) if (Math.hypot(made[n]! - x, made[n + 1]! - z) < (made[n + 2]! + size) * 0.5 * TIGHT) return false;
    return true;
  };
  for (const { share, most, steep, place } of zones) {
    // Many small ones and few large ones, as ice breaks. The large ones find their places first.
    const sizes = Array.from({ length: Math.round(count * share) }, () => Math.min(most, SMALLEST / (1 - random() * (1 - (SMALLEST / most) ** steep)) ** (1 / steep))).sort((a, b) => b - a);
    for (let size of sizes) for (let tries = 0; tries < 60; tries++) {
      const spot = place(); if (tries % 12 === 11) size = Math.max(SMALLEST, size * 0.75); if (!spot) continue;
      const p = pointAt(spot[0], spot[1]); if (!free(p.x, p.z, size)) continue;
      const n = made.length, k = key(p.x, p.z), kind = size > 0.32 ? Math.floor(random() * LUMPS) : random() < 0.55 ? Math.floor(random() * 4) : LUMPS + Math.floor(random() * 2); made.push(p.x, p.z, size, kind + random() * 0.999); const list = grid.get(k); if (list) list.push(n); else grid.set(k, [n]); break;
    }
  }
  const all = made.length / 4, order = Array.from({ length: all }, (_, n) => ({ n, rank: Math.sqrt(made[n * 4 + 2]!) * (0.25 + random()) })).sort((a, b) => b.rank - a.rank), out = new Float32Array(count * 4);
  order.slice(0, count).forEach(({ n }, k) => { for (let c = 0; c < 4; c++) out[k * 4 + c] = made[n * 4 + c]!; });
  return out;
}

// ---- The clock ----

/** One step of the ice, in seconds, and the most steps for one picture. */
const STEP = 1 / 60, MOST = 4;
/** Steps after which the ice lies as if it had been there all along. */
export const SETTLE = 90;
/** Decides how many steps a picture needs. After a pause, or when the time is set, the ice begins anew and settles at once. */
export class Clock {
  /** How far the picture is between the last two steps, 0 to 1. */ part = 1;
  private due = 0; private was = NaN;
  /** The steps to take, or -1 to begin anew. */
  next(tick: number, seconds: number): number {
    const ahead = (tick - this.was) / 60; this.was = tick;
    if (!(Math.abs(ahead) < 1.5)) { this.due = 0; this.part = 1; return -1; }
    // What a slow computer cannot keep up with is left out.
    this.due += Math.min(seconds, MOST * STEP); const steps = Math.min(MOST, Math.floor(this.due / STEP + 1e-6)); this.due = Math.max(0, Math.min(STEP, this.due - steps * STEP));
    if (steps || seconds > 0) this.part = this.due / STEP; return steps;
  }
}

// ---- The pieces ----

/** All shapes with the same number of points, one row of places and one of normals for each, so all pieces are one draw. They are 1 wide and 1 high. */
function shapes() {
  const list: BufferGeometry[] = [plate(3, 9, 0.2, true), plate(8, 7, 0.26, true), plate(21, 5, 0.24, true), plate(34, 6, 0.3, true), pancake(2), chunk(5, 0), chunk(9, 0)], many = Math.max(...list.map((g) => g.attributes.position!.count)), data = new Float32Array(many * KINDS * 2 * 4);
  list.forEach((g, k) => {
    // A pancake is hollow on top; the water would stand in it.
    if (k === 4) { const a = g.attributes.position!; for (let v = 0; v < a.count; v++) if (a.getY(v) > 0) a.setY(v, 0.05 + (a.getY(v) - 0.05) * 0.35); g.computeVertexNormals(); }
    g.computeBoundingBox(); const { min: low, max: top } = g.boundingBox!, tall = top.y - low.y, p = g.attributes.position!, n = g.attributes.normal!;
    for (let v = 0; v < p.count; v++) { data.set([p.getX(v), (p.getY(v) - low.y) / tall, p.getZ(v)], (k * 2 * many + v) * 4); data.set([n.getX(v), n.getY(v) * tall, n.getZ(v), tall], ((k * 2 + 1) * many + v) * 4); }
  });
  const map = new DataTexture(data, many, KINDS * 2, RGBAFormat, FloatType); map.minFilter = map.magFilter = NearestFilter; map.needsUpdate = true;
  return { map, many };
}

/** Squares in which a piece looks for others. None is wider than one. */
const CELL = LARGEST, ACROSS = Math.ceil(LAND.w / CELL), DOWN = Math.ceil(LAND.h / CELL);
const BOATS = 8, FLOES = 8;

export class Brash {
  readonly root: Object3D;
  /** Where the pieces are, on the graphics card, for checks: x, z, turn, and how far under the ship. */ readonly places: StorageBufferAttribute;
  private readonly renderer: WebGPURenderer;
  private readonly clock = new Clock();
  private readonly boats = Array.from({ length: BOATS }, () => new Vector4()); private readonly speeds = Array.from({ length: BOATS }, () => new Vector4()); private readonly floes = Array.from({ length: FLOES }, () => new Vector4());
  private readonly planes = Array.from({ length: 6 }, () => new Vector4(0, 0, 0, 1e6)); private readonly eye = uniform(new Vector4());
  private readonly time = uniform(0); private readonly now = uniform(0); private readonly part = uniform(1); private readonly course: Course;
  private readonly begin: ComputeNode[]; private readonly step: ComputeNode[]; private readonly sight: ComputeNode[];
  private camera: Camera | null = null; private readonly view = new Matrix4(); private readonly frustum = new Frustum(); private moved = 0;

  /** Lays out the ice and gets its programs ready. */
  static async open({ renderer, waves }: Pick<Ground, 'renderer' | 'waves'>, course: Course) {
    const water = await fairway(course), b = new Brash(renderer, course, water, waves); await breathe();
    await renderer.compileComputeAsync([...b.begin, ...b.step, ...b.sight] as never); return b;
  }

  private constructor(renderer: WebGPURenderer, course: Course, water: Fairway, waves: Ground['waves']) {
    this.renderer = renderer; this.course = course; const neighbours = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true, count = neighbours ? PIECES.webgpu : PIECES.webgl2;
    // Place, turn, and how far it is under the ship; and the same one step earlier. Speed along x and z, spin, and how much it is shaken.
    const at = instancedArray(count, 'vec4'), was = instancedArray(count, 'vec4'), go = instancedArray(count, 'vec4'), own = instancedArray(scatter(course, water, count), 'vec4'); this.places = at.value as unknown as StorageBufferAttribute;
    const read = <T extends 'vec4' | 'uint'>(b: { value: unknown }, type: T) => storage(b.value as never, type).toReadOnly(), wasRead = neighbours ? read(was, 'vec4') : was, ownRead = read(own, 'vec4');
    const one = <T extends 'vec4' | 'uint'>(b: unknown, n: Node) => (b as { element(n: Node): Node<T> }).element(n);
    const boats = uniformArray<'vec4'>(this.boats, 'vec4'), speeds = uniformArray<'vec4'>(this.speeds, 'vec4'), floes = uniformArray<'vec4'>(this.floes, 'vec4'), now = this.now as unknown as Float;

    this.begin = [Fn(() => {
      const mine = one<'vec4'>(ownRead, instanceIndex).toVar(), place = vec4(mine.xy, mine.w.mul(51.7), 0).toVar();
      one<'vec4'>(at, instanceIndex).assign(place); one<'vec4'>(was, instanceIndex).assign(place); one<'vec4'>(go, instanceIndex).assign(vec4(0));
    })().compute(count)];

    // The first piece in each square, and for each piece the next one in the same square; one more than the number of the piece, and 0 for none.
    const heads = instancedArray(neighbours ? ACROSS * DOWN : 1, 'uint'), nexts = instancedArray(neighbours ? count : 1, 'uint'), firsts = read(heads, 'uint'), others = read(nexts, 'uint'); const atomic = (storage(heads.value, 'uint') as unknown as { toAtomic(): unknown }).toAtomic();
    const square = (p: Vec2) => p.sub(vec2(LAND.x, LAND.z)).div(CELL).floor().clamp(vec2(0), vec2(ACROSS - 1, DOWN - 1));
    const sort = !neighbours ? [] : [
      Fn(() => { atomicStore(one<'uint'>(atomic, instanceIndex), uint(0)); })().compute(ACROSS * DOWN),
      Fn(() => {
        const p = one<'vec4'>(at, instanceIndex).toVar(), q = square(p.xy as Vec2).toVar(), cell = uint(q.y.mul(ACROSS).add(q.x)).toVar();
        one<'vec4'>(was, instanceIndex).assign(p);
        one<'uint'>(nexts, instanceIndex).assign(atomicExchange(one<'uint'>(atomic, cell), uint(instanceIndex.add(uint(1)))));
      })().compute(count),
    ];

    const move = Fn(() => {
      const from = one<'vec4'>(neighbours ? wasRead : at, instanceIndex).toVar(), speed = one<'vec4'>(go, instanceIndex).toVar(), mine = one<'vec4'>(ownRead, instanceIndex).toVar();
      const p = from.xy.toVar(), v = speed.xy.toVar(), spin = speed.z.toVar(), shake = speed.w.toVar(), size = mine.z, r = size.mul(0.5 * TIGHT).toVar(), seed = mine.w.fract().toVar();
      // The current: wide, slow eddies, a little wind, and the pull back to the water that it belongs to, which closes a track again.
      const home = mine.xy.sub(p).toVar(), away = max(length(home), 1e-4).toVar();
      const want = vec2(sin(p.y.mul(0.11).add(now.mul(0.05))).add(sin(p.x.mul(0.043).sub(now.mul(0.031)))), sin(p.x.mul(0.093).sub(now.mul(0.043))).add(sin(p.y.mul(0.051).add(now.mul(0.037))))).mul(0.05).add(vec2(0.026, 0.018)).toVar();
      want.addAssign(home.div(away).mul(min(away.mul(0.15), 0.95))); const shift = vec2(0).toVar(), grip = float(1.5).div(size.add(0.55)).toVar(), stir = float(0).toVar();

      // The ship. What is close to its side goes along with it; what gets far under it dives and comes up again behind it.
      const q = fromShip(p as Vec2).toVar(), h = hull(q as Vec2).toVar(), ahead = SAILING.at.zw, right = vec2(ahead.y.negate(), ahead.x), under = smoothstep(1, 2.4, h.x.negate().add(size.mul(0.3))).toVar();
      const out = ahead.mul(h.y).add(right.mul(h.z)).toVar(), near = r.sub(h.x).toVar(), pace = SAILING.power;
      If(near.greaterThan(0), () => { shift.addAssign(out.mul(near).mul(under.oneMinus()).mul(0.22)); stir.assign(max(stir, pace.mul(0.6))); });
      const beside = smoothstep(3.2, 0.2, h.x).mul(pace).toVar(); want.addAssign(ahead.mul(beside.mul(0.3))); stir.assign(max(stir, beside.mul(smoothstep(8, 34, q.x)).mul(0.75)));
      // The two screws push the ice back and apart.
      const aft = q.x.negate().sub(SHIP.long).toVar(), jet = exp(max(aft, 0).div(-13)).mul(smoothstep(-2, 1.5, aft)).mul(exp(pow(abs(q.y).sub(4.4).div(3.6), 2).negate())).mul(pace).toVar();
      want.subAssign(ahead.mul(jet.mul(2.3))); want.addAssign(right.mul(q.y.div(9)).mul(jet.mul(0.8))); stir.assign(max(stir, jet));

      // The boats: a push from the hull, and a wave along the side and behind that rocks the ice and spreads it.
      Loop(BOATS, ({ i }) => {
        const b = one<'vec4'>(boats, i).toVar(), s = one<'vec4'>(speeds, i).toVar(), d = p.sub(b.xy).toVar();
        If(b.w.greaterThan(0).and(dot(d, d).lessThan(400)), () => {
          const way = vec2(sin(b.z), cos(b.z)).toVar(), along = d.dot(way).toVar(), across = d.y.mul(way.x).sub(d.x.mul(way.y)).negate().toVar(), fast = s.z;
          const to = d.sub(way.mul(along.clamp(-1.7, 1.7))).toVar(), far = max(length(to), 1e-3).toVar(), n = to.div(far).toVar(), deep = r.add(0.95).sub(far).toVar();
          If(deep.greaterThan(0), () => { shift.addAssign(n.mul(deep.mul(0.4))); v.addAssign(n.mul(max(fast.mul(0.3).add(0.4).sub(v.dot(n)), 0))); spin.addAssign(across.sign().mul(fast).mul(seed.sub(0.4)).mul(0.12)); stir.assign(1); });
          // The bow wave runs out to the sides at a slant.
          const back = along.negate().add(1.5).toVar(), wide = back.mul(0.26).add(1).toVar(), wave = exp(pow(abs(across).sub(wide).div(0.9), 2).negate()).mul(smoothstep(-0.4, 0.6, back)).mul(smoothstep(20, 5, back)).mul(min(fast.div(16), 1.4)).toVar();
          v.addAssign(vec2(way.y, way.x.negate()).mul(across.sign()).mul(wave.mul(0.16))); stir.assign(max(stir, wave));
          // The water that the boat drags along.
          const wake = exp(pow(across.div(1.1), 2).negate()).mul(smoothstep(0.5, 2, back)).mul(smoothstep(16, 3, back)).mul(min(fast.div(16), 1.4)); v.addAssign(way.mul(wake.mul(0.1))); stir.assign(max(stir, wake));
        });
      });

      // The others: whoever overlaps moves apart, the lighter one more.
      if (neighbours) {
        const push = vec2(0).toVar(), cell = square(p as Vec2).toVar(), weight = size.mul(size).toVar();
        Loop({ start: int(-1), end: int(1), condition: '<=', name: 'gy' } as never, { start: int(-1), end: int(1), condition: '<=', name: 'gx' } as never, (({ gx, gy }: { gx: Node<'int'>; gy: Node<'int'> }) => {
          const c = cell.add(vec2(float(gx), float(gy))).toVar();
          If(c.x.greaterThanEqual(0).and(c.y.greaterThanEqual(0)).and(c.x.lessThan(ACROSS)).and(c.y.lessThan(DOWN)), () => {
            const n = one<'uint'>(firsts, uint(c.y.mul(ACROSS).add(c.x))).toVar() as unknown as Uint & { assign(v: Node): void };
            Loop(n.greaterThan(uint(0)) as never, (() => {
              const other = n.sub(uint(1)).toVar(), o = one<'vec4'>(wasRead, other).toVar(), d = p.sub(o.xy).toVar(), wide = one<'vec4'>(ownRead, other).z.toVar(), reach = wide.mul(0.5 * TIGHT).add(r).toVar(), l2 = dot(d, d).toVar();
              If(l2.lessThan(reach.mul(reach)).and(l2.greaterThan(1e-8)), () => { const l = sqrt(l2).toVar(), theirs = wide.mul(wide); push.addAssign(d.div(l).mul(reach.sub(l)).mul(theirs.div(theirs.add(weight))).mul(o.w.oneMinus())); });
              n.assign(one<'uint'>(others, other));
            }) as never);
          });
        }) as never);
        push.mulAssign(0.55); const much = max(length(push), 1e-5).toVar(); push.mulAssign(min(float(0.06).div(much), 1)); push.mulAssign(under.oneMinus()); shift.addAssign(push); v.addAssign(push.mul(7)); spin.addAssign(push.x.sub(push.y).mul(seed.sub(0.5)).mul(9));
      }

      // What stands still, and the floes.
      const land = fairwayAt(water, p as Vec2).toVar(), over = r.sub(land.x).add(0.05).toVar();
      If(over.greaterThan(0), () => { shift.addAssign(land.yz.mul(min(over.mul(0.25), 0.25))); v.subAssign(land.yz.mul(min(v.dot(land.yz), 0))); });
      Loop(FLOES, ({ i }) => { const f = one<'vec4'>(floes, i).toVar(), d = p.sub(f.xy).toVar(), l = max(length(d), 1e-3).toVar(), deep = f.z.add(r).sub(l).toVar(); If(f.z.greaterThan(0).and(deep.greaterThan(0)), () => { shift.addAssign(d.div(l).mul(deep.mul(0.25))); }); });

      v.addAssign(want.sub(v).mul(min(grip.mul(STEP), 1))); const fast = max(length(v), 1e-4).toVar(); v.mulAssign(min(float(9).div(fast), 1));
      p.addAssign(v.mul(STEP).add(shift)); spin.mulAssign(1 - 0.9 * STEP); spin.assign(spin.clamp(-3, 3)); shake.assign(max(shake.mul(Math.exp(-STEP / 0.9)), stir));
      if (!neighbours) one<'vec4'>(was, instanceIndex).assign(from);
      one<'vec4'>(at, instanceIndex).assign(vec4(p, from.z.add(spin.add(seed.sub(0.5).mul(0.05)).mul(STEP)), under)); one<'vec4'>(go, instanceIndex).assign(vec4(v, spin, shake));
    })().compute(count);
    this.step = [...sort, move];

    // Only what can be seen, or throws a shadow into the picture, is drawn: a list and its length, both written by the graphics card.
    const { map, many } = shapes(), g = new BufferGeometry(), seen = instancedArray(neighbours ? count : 1, 'uint');
    if (neighbours) {
      const draw = new IndirectStorageBufferAttribute(new Uint32Array([many, 0, 0, 0]), 1), order = (storage(draw as never, 'uint') as unknown as { toAtomic(): unknown }).toAtomic(), planes = uniformArray<'vec4'>(this.planes, 'vec4'); g.setIndirect(draw);
      this.sight = [
        Fn(() => { atomicStore(one<'uint'>(order, uint(1)), uint(0)); })().compute(1),
        Fn(() => {
          const p = one<'vec4'>(wasRead, instanceIndex), size = one<'vec4'>(ownRead, instanceIndex).z.toVar(), here = vec3(p.x, 0, p.y).toVar(), eye = this.eye as unknown as Vec4;
          // Smaller than about half a point of the picture, so nothing pops up. Shadows are up to ten times as long as the ice is high.
          const shows = size.mul(eye.w).greaterThan(length(here.sub(eye.xyz)).mul(0.55)).and(size.greaterThan(0)).and(p.w.lessThan(0.97)).toVar();
          Loop(6, ({ i }) => { const plane = one<'vec4'>(planes, i); shows.assign(shows.and(plane.xyz.dot(here).add(plane.w).greaterThan(size.mul(-1).sub(3)))); });
          If(shows, () => { one<'uint'>(seen, atomicAdd(one<'uint'>(order, uint(1)), uint(1))).assign(instanceIndex); });
        })().compute(count),
      ];
    } else this.sight = [];

    g.setAttribute('position', new BufferAttribute(new Float32Array(many * 3), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(many * 3).fill(1), 3));
    const mesh = new Mesh(g, this.material(map, waves, (n) => { const k = neighbours ? one<'uint'>(read(seen, 'uint'), n) : n; return { at: one<'vec4'>(read(at, 'vec4'), k), was: one<'vec4'>(read(was, 'vec4'), k), go: one<'vec4'>(read(go, 'vec4'), k), own: one<'vec4'>(ownRead, k) }; }));
    (mesh as unknown as { count: number }).count = count; mesh.name = 'brash'; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.userData.moves = true;
    mesh.onBeforeRender = (_, __, camera) => { if ((camera as PerspectiveCamera).isPerspectiveCamera) this.camera = camera; };
    this.root = mesh;
  }

  /** Snow and ice like all other ice of the game, but its pattern moves along with each piece. */
  private material(map: DataTexture, waves: Ground['waves'], piece: (n: Node) => { at: Vec4; was: Vec4; go: Vec4; own: Vec4 }) {
    const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.5 }), DEEP_ICE = new Color(0x3f88a8), LIGHT_ICE = new Color(0xc4e0e8), spot = varying(vec4(0), 'brashSpot'), look = varying(vec4(0), 'brashLook'), time = this.time as unknown as Float;
    m.name = 'brash'; m.shadowSide = DoubleSide;
    m.positionNode = Fn(() => {
      const { at, was, go, own } = piece(instanceIndex), a = at.toVar(), b = was.toVar(), mine = own.toVar(), shake = go.w.toVar(), size = mine.z, kind = int(mine.w.floor()).toVar(), seed = mine.w.fract().toVar();
      const place = mix(b, a, this.part as unknown as Float).toVar(), p = textureLoad(map, ivec2(int(vertexIndex), kind.mul(2))).xyz.toVar(), n = (textureLoad(map, ivec2(int(vertexIndex), kind.mul(2).add(1))) as unknown as Vec4).toVar();
      const lump = float(kind.greaterThanEqual(int(LUMPS)) as unknown as Float).toVar(), tall = mix(size.mul(0.1).add(0.07).mul(seed.mul(0.7).add(0.65)), size.mul(0.6), lump).toVar(), dry = mix(size.mul(0.035).add(0.022).mul(seed.mul(0.8).add(0.6)), size.mul(0.2), lump).toVar();
      const s = sin(place.z).toVar(), c = cos(place.z).toVar(), wide = vec3(size, tall, size.mul(seed.mul(0.35).add(0.75)));
      const turned = (q: Vec3) => vec3(q.x.mul(c).add(q.z.mul(s)), q.y, q.z.mul(c).sub(q.x.mul(s))) as Vec3, body = turned(p.mul(wide) as Vec3).toVar(), face = turned(n.xyz.div(wide) as Vec3).normalize().toVar();
      // Each lies a little askew, rocks slowly, and much more after a wave. Large plates lie calmer.
      const calm = float(1).div(size.mul(1.3).add(0.8)).toVar(), turn = seed.mul(40).toVar(), lean = vec2(sin(turn), cos(turn)).mul(mix(0.035, 0.22, lump)).add(vec2(sin(time.mul(0.9).add(turn)), sin(time.mul(0.77).add(turn.mul(1.7)))).mul(0.016)).add(vec2(sin(time.mul(4.3).add(turn.mul(2.1))), sin(time.mul(3.7).add(turn.mul(3.3)))).mul(shake.mul(0.17))).mul(calm).toVar(), wave = waves(place.xy as Vec2).toVar(); lean.addAssign(wave.yz);
      const y = body.y.sub(tall).add(dry).add(body.x.mul(lean.x)).add(body.z.mul(lean.y)).add(sin(time.mul(1.1).add(turn)).mul(0.008)).add(sin(time.mul(3.9).add(turn.mul(1.3))).mul(shake).mul(0.035)).sub(place.w.mul(3)).add(wave.x);
      normalLocal.assign(vec3(face.x.sub(lean.x.mul(face.y)), face.y, face.z.sub(lean.y.mul(face.y))).normalize());
      (spot as unknown as { assign(v: Node): void }).assign(vec4(p.x.mul(wide.x), p.y.mul(tall), p.z.mul(wide.z), seed)); (look as unknown as { assign(v: Node): void }).assign(vec4(lump, shake, size, wave.x));
      return vec3(place.x.add(body.x), y, place.y.add(body.z));
    })();

    const picture = clouds(), seed = spot.w, big = texture(picture, spot.xz.mul(0.21).add(vec2(seed.mul(7.3), seed.mul(3.1)))).toVar(), fine = texture(picture, spot.xz.add(spot.y.mul(0.7)).mul(0.9).add(seed.mul(5.7))).toVar();
    const wn = normalize(normalWorldGeometry).toVar(), up = wn.y, high = positionWorld.y.sub(look.w);
    // Some carry snow, some are bare and full of air, some clear. The sea keeps the rim wet, and a wave washes over the small ones.
    const milky = smoothstep(0.3, 0.62, big.z.mul(0.7).add(fine.z.mul(0.3))).toVar(), snowy = smoothstep(0.28, 0.6, seed.add(big.z.sub(0.5).mul(0.7))).mul(look.x.mul(0.75).oneMinus());
    const wet = smoothstep(0.05, 0.008, high.add(fine.z.sub(0.5).mul(0.035))).toVar(), cover = snowy.mul(smoothstep(0.62, 0.86, up)).mul(wet.oneMinus()).mul(look.y.mul(smoothstep(0.7, 0.25, look.z)).mul(0.5).oneMinus()).toVar();
    const deep = vec3(DEEP_ICE.r, DEEP_ICE.g, DEEP_ICE.b), light = vec3(LIGHT_ICE.r, LIGHT_ICE.g, LIGHT_ICE.b), clear = mix(mix(deep, light, milky.mul(0.75).add(0.12).sub(look.x.mul(0.2))), light.mul(1.1), fine.w.mul(0.45)).mul(mix(vec3(0.42, 0.62, 0.72), vec3(1), smoothstep(-0.1, 0.75, up))).toVar();
    const ice = clear.mul(mix(vec3(1), vec3(0.5, 0.7, 0.76), wet)).toVar(), snow = mix(vec3(0.63, 0.72, 0.82), vec3(0.85, 0.88, 0.9), smoothstep(0.3, 0.65, fine.z));
    m.colorNode = mix(ice, snow, cover); m.roughnessNode = mix(mix(milky.mul(0.25).add(0.22), 0.1, wet), 0.9, cover);
    const slope = fine.xy.mul(2).sub(1.004).mul(mix(0.35, 0.22, cover)), v = cameraViewMatrix.mul(vec4(slope.x, 0, slope.y, 0)).xyz, plain = normalView; m.normalNode = normalize(plain.sub(v.sub(plain.mul(dot(v, plain)))));
    // The low sun shines through thin rims, as in `frozen`.
    const rim = abs(dot(normalView, positionViewDirection)).oneMinus(), against = dot(normalize(positionWorld.sub(cameraPosition)), NOW.sun).max(0), through = rim.mul(rim).mul(against.mul(against).mul(2.2).add(0.5)).add(dot(wn, NOW.sun).mul(0.25).add(0.6));
    m.emissiveNode = mix(ice, light.mul(vec3(0.55, 0.9, 1)), 0.4).mul(0.09).mul(NOW.through).mul(through).mul(cover.oneMinus());
    return m;
  }

  /** `height`: of the picture, in points. `ship`: the icebreaker, where it is at this tick. */
  update(time: number, seconds: number, eye: Vector3, height: number, traffic: Traffic, ship: Obstacle) {
    const { renderer, camera } = this; sail(ship, traffic.tick); this.time.value = time % 3600;
    this.boats.forEach((v, n) => { const b = traffic.boats[n]; if (b && b.y < 0.35) { v.set(b.x, b.z, b.yaw, 1); this.speeds[n]!.set(b.vx, b.vz, Math.hypot(b.vx, b.vz), 0); } else v.w = 0; });
    const ice = this.course.movingAt(traffic.tick).filter((o) => o.kind === 'floe'); this.floes.forEach((v, n) => { const f = ice[n]; if (f) v.set(f.x, f.z, f.radius, 0); else v.z = 0; });
    let steps = this.clock.next(traffic.tick, seconds);
    if (steps < 0) { this.moved = 0; renderer.compute(this.begin as never); steps = SETTLE; }
    for (let n = 0; n < steps; n++) { this.now.value = this.moved = (this.moved + STEP) % 7200; renderer.compute(this.step as never); }
    this.part.value = this.clock.part;
    if (!this.sight.length) return;
    // The camera stands where it will be drawn from, but its matrix is not up to date yet.
    let sharp = height; if (camera) { camera.updateMatrixWorld(); this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.view, camera.coordinateSystem); this.frustum.planes.forEach(({ normal, constant }, n) => this.planes[n]!.set(normal.x, normal.y, normal.z, constant)); sharp *= camera.projectionMatrix.elements[5]! / 2; }
    this.eye.value.set(eye.x, eye.y, eye.z, sharp); renderer.compute(this.sight as never);
  }
}
