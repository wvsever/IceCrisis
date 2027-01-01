/**
 * Falling snow that is moved on the graphics card. Each flake keeps its own place and speed in memory there, so it is carried off by gusts, whirls
 * behind whatever drives past, and comes to rest on the ground. `snowfall.ts` works out each flake from the time alone: cheaper to think about, but nothing can touch it.
 */
import { Group, MathUtils, Vector3, Vector4 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, exp, float, Fn, hash, If, instanceIndex, instancedArray, length, max, mix, mod, select, sin, smoothstep, uniform, uniformArray, vec3, vec4 } from 'three/tsl';
import { flecks, type Flecks, type Reveals } from './flecks.ts';
import { dusted, type Float, type Snowfield, type Vec2, type Vec3, type Vec4 } from './snowfield.ts';

/** A lamp that lights the flakes near it: where it hangs, where it shines to, how strong, and the cosines between which its beam ends. */
export interface Lamp { at: Vector3; way: Vector3; power: number; /** Cosine where its beam begins and where it is full. */ from: number; to: number; colour?: readonly [number, number, number] }
export interface FallOptions { count?: number; /** How many without WebGPU. */ fewer?: number; /** Share of a flake's place that far air hides. */ haze(at: Vec3): Float; lamps?: readonly Lamp[]; /** Where the snow is laid over the finished scene: see `Picture.reveals`. */ reveals?: Reveals }
/** Metres of the two boxes that go along with the camera: width and height. Close flakes are single, far ones only make the air thick. */
const NEAR = [26, 11], FAR = [84, 30] as const, /** Share in the near one. */ SHARE = 0.42;

export class FallingSnow {
  readonly root = new Group(); private readonly mesh: Flecks; private readonly work; private readonly count: number;
  private readonly eye = uniform(new Vector3()); private readonly dt = uniform(0); private readonly time = uniform(0); private readonly blows = uniform(new Vector3());
  private readonly mover = uniform(new Vector3(0, -99, 0)); private readonly goes = uniform(new Vector3()); private readonly begins = uniform(1); private readonly lamps: readonly Lamp[]; private readonly lit: Vector4[];

  constructor(renderer: WebGPURenderer, field: Snowfield, { count = 30_000, fewer = 7000, haze, lamps = [], reveals = null }: FallOptions) {
    const native = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true, many = this.count = native ? count : fewer, { eye, dt, time, blows, mover, goes } = this;
    /** Place and size; speed and chance. */
    const A = instancedArray(many, 'vec4'), B = instancedArray(many, 'vec4'), near = (n: Node1) => float(n).lessThan(many * SHARE);
    this.work = Fn(() => {
      const a = A.element(instanceIndex).toVar(), b = B.element(instanceIndex).toVar(), close = near(instanceIndex as never), wide = select(close, NEAR[0]!, FAR[0]).toVar(), tall = select(close, NEAR[1]!, FAR[1]).toVar(), box = vec3(wide, tall, wide).toVar(), middle = eye.add(vec3(0, tall.mul(0.2), 0)).toVar();
      const chance = (k: number) => hash(instanceIndex.add(k * 7919)) as unknown as Float;
      If(this.begins.greaterThan(0.5), () => { a.assign(vec4(vec3(chance(1), chance(2), chance(3)).sub(0.5).mul(box).add(middle), chance(4))); b.assign(vec4(0, -1, 0, chance(5))); });
      const p = a.xyz.toVar(), weight = a.w, q = (f: number, s: number) => vec3(sin(p.y.mul(f).add(p.z.mul(f * 0.8)).add(time.mul(s))), sin(p.z.mul(f * 0.9).add(p.x.mul(f * 0.7)).sub(time.mul(s * 0.8))).mul(0.5), sin(p.x.mul(f * 0.85).add(p.y.mul(f * 1.1)).add(time.mul(s * 1.2))));
      // Gusts run over the yard with the wind.
      const along = p.x.mul(blows.x).add(p.z.mul(blows.z)).toVar(), gust = sin(along.mul(0.11).sub(time.mul(0.62))).mul(0.5).add(sin(along.mul(0.23).add(p.x.sub(p.z).mul(0.07)).sub(time.mul(1.13))).mul(0.3)).add(0.95).max(0.15);
      const air = vec3(blows.x, 0, blows.z).mul(blows.y).mul(gust).add(q(0.55, 0.7).mul(0.55)).add(q(1.9, 1.9).mul(b.w.mul(0.35).add(0.1))).toVar();
      // What drives past pushes the air to its sides and drags it along behind.
      const off = p.sub(mover).toVar(), fast = length(goes).toVar(), far = length(off).toVar(), close2 = exp(far.mul(far).mul(-0.075)).toVar(), ahead = dot(off, goes).div(fast.mul(far).max(0.05)).toVar();
      air.addAssign(goes.mul(close2).mul(mix(float(0.85), float(0.35), ahead.mul(0.5).add(0.5)))); air.addAssign(off.div(far.max(0.4)).mul(fast).mul(close2).mul(0.45)); air.y.addAssign(fast.mul(close2).mul(0.22));
      const hold = exp(dt.mul(mix(float(5.5), float(2.6), weight)).negate()), v = air.add(b.xyz.sub(air).mul(hold)).toVar(); v.y.assign(mix(air.y.sub(weight.mul(0.65).add(0.75)), b.y, hold));
      p.addAssign(v.mul(dt));
      // Flakes that leave the box come in again on its other side; those that have landed fall once more from the top.
      const ground = field.land(p.xz as unknown as Vec2).x, landed = p.y.lessThan(ground.add(0.01)).toVar();
      If(landed, () => { p.assign(vec3(hash(instanceIndex.add(time.mul(977).toUint())).sub(0.5).mul(wide).add(middle.x), p.y.add(tall), hash(instanceIndex.add(time.mul(1543).toUint()).add(17)).sub(0.5).mul(wide).add(middle.z))); });
      p.assign(mod(p.sub(middle).add(box.mul(0.5)), box).add(middle).sub(box.mul(0.5)));
      A.element(instanceIndex).assign(vec4(p, weight)); B.element(instanceIndex).assign(vec4(v, b.w));
    })().compute(many).setName('Falling snow');

    this.lamps = lamps; this.lit = lamps.flatMap(() => [new Vector4(), new Vector4(), new Vector4()]); const shine = lamps.length ? uniformArray(this.lit, 'vec4') : null;
    const read = (s: typeof A) => (native ? s.element(instanceIndex) : s.toAttribute()) as unknown as Vec4;
    this.mesh = flecks(many, 7, () => {
      const a = read(A).toVar(), b = read(B).toVar(), at = a.xyz.toVar() as unknown as Vec3, close = near(instanceIndex as never), wide = select(close, NEAR[0]!, FAR[0]), tall = select(close, NEAR[1]!, FAR[1]), off = at.sub(cameraPosition).toVar(), far = length(off).toVar();
      const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1))).toVar(), room = clip.w.add(0.6), seen = clip.w.greaterThan(0.3).and(clip.x.abs().lessThan(room)).and(clip.y.abs().lessThan(room)), alpha = float(0).toVar(), colour = vec3(1).toVar();
      If(seen, () => {
        // Nothing appears at the walls of the box, and nothing flies into the eye.
        const edge = max(off.x.abs(), off.z.abs()).div(wide.mul(0.5)); alpha.assign(smoothstep(1, 0.8, edge).mul(smoothstep(1, 0.8, off.y.sub(tall.mul(0.2)).abs().div(tall.mul(0.5)))).mul(smoothstep(0.9, 3.2, far)).mul(haze(at).oneMinus()).mul(select(close, 0.9, 0.8)));
        const { bright, dark } = dusted({ ...field, shown: (c) => c, hazed: (c) => c }, at, float(1) as unknown as Float), light = mix(dark, bright, b.w.mul(0.45).add(0.35)).mul(field.bright ?? 1).toVar();
        if (shine) for (let n = 0; n < lamps.length; n++) {
          const from = shine.element(n * 3) as unknown as Vec4, to = shine.element(n * 3 + 1) as unknown as Vec4, tone = shine.element(n * 3 + 2) as unknown as Vec4, ray = at.sub(from.xyz).toVar(), long = max(length(ray), 0.5).toVar();
          light.addAssign(tone.xyz.mul(from.w).mul(smoothstep(to.w, tone.w, dot(ray.div(long), to.xyz))).div(long.mul(long).add(6)));
        }
        colour.assign(field.shown(light as unknown as Vec3));
      });
      return { at, run: b.xyz.mul(0.014) as unknown as Vec3, wide: mix(float(0.016), float(0.05), b.w.mul(b.w)).mul(select(close, 1, 1.5)) as unknown as Float, colour: colour as unknown as Vec3, alpha: alpha as unknown as Float };
    }, reveals);
    this.root.add(this.mesh);
  }
  /** `wind`: where it blows to, one long, and metres a second. `mover`: something large and its speed. Call it before the picture. */
  update(renderer: WebGPURenderer, time: number, seconds: number, eye: Vector3, wind: { x: number; z: number; speed: number }, mover?: { at: Vector3; goes: Vector3 }) {
    this.time.value = time % 3600; this.dt.value = MathUtils.clamp(seconds, 0, 0.1); this.eye.value.copy(eye); this.blows.value.set(wind.x, wind.speed, wind.z); if (mover) { this.mover.value.copy(mover.at); this.goes.value.copy(mover.goes); }
    this.lamps.forEach(({ at, way, power, from, to, colour = [1, 0.84, 0.6] }, n) => { this.lit[n * 3]!.set(at.x, at.y, at.z, power); this.lit[n * 3 + 1]!.set(way.x, way.y, way.z, from); this.lit[n * 3 + 2]!.set(colour[0], colour[1], colour[2], to); });
    if (!seconds && !this.begins.value) return; renderer.compute(this.work); this.begins.value = 0;
  }
  /** From 0 to 1: how many of the flakes there are. Those that are left are spread as before. */
  set share(s: number) { this.mesh.geometry.instanceCount = Math.max(1, Math.round(this.count * s)); }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.work.dispose(); }
}
type Node1 = Parameters<typeof float>[0];
