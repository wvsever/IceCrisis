import { Vector2, Vector4 } from 'three';
import { StorageBufferAttribute, type Node } from 'three/webgpu';
import { Fn, instanceIndex, storage, uint, uniform, vec4, min, length, max, float } from 'three/tsl';
import { DT } from '../simulation/constants';
import { FUR_MOTION_LIMIT, type FurMotionForcing, type FurMotionSnapshot } from '../../../../../arctic-engine/creatures/fur-motion.ts';
import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';

export const REGIONAL_GUIDE_BYTES = 64;
type Vec2 = Node<'vec2'>;

/** Two regional guides, not authored strands. One vec4 per guide contains
 * offset.xy and velocity.xy; two additional vec4s hold previous endpoints.
 * Storage belongs to the admitted Three renderer for its entire lifetime.
 * The CPU supplies forcing only; integration and interpolation data remain GPU-side. */
export class NativeFurGuides {
  readonly attribute: StorageBufferAttribute;
  readonly values;
  private readonly targets = uniform(new Vector4());
  private readonly rates = uniform(new Vector2());
  private tick: number;

  constructor(private readonly compute: NativeCompute, private readonly id: string, initial: FurMotionSnapshot) {
    this.tick = initial.tick;
    if (!Number.isSafeInteger(this.tick) || this.tick < 0) throw new RangeError('Invalid guide cursor');
    const data = new Float32Array([
      ...initial.short.offset, ...initial.short.velocity,
      ...initial.long.offset, ...initial.long.velocity,
      ...initial.previous.short, 0, 0,
      ...initial.previous.long, 0, 0,
    ]);
    if (data.length !== 16 || !data.every(Number.isFinite)) throw new RangeError('Invalid guide state');
    this.attribute = new StorageBufferAttribute(data, 4);
    const values = this.values = storage(this.attribute, 'vec4');
    const bound = (v: Vec2, limit: number) => v.mul(min(1, float(limit).div(max(length(v), 1e-8))));
    const kernel = Fn(() => {
      const i = instanceIndex;
      const prior = values.element(i).toVar();
      const long = i.equal(uint(1));
      const goal = long.select(this.targets.zw, this.targets.xy) as Vec2;
      const rate = long.select(this.rates.y, this.rates.x);
      const decay = rate.mul(-DT).exp();
      const delta = prior.xy.sub(goal);
      const v = prior.zw.add(delta.mul(rate));
      const offset = bound(goal.add(delta.add(v.mul(DT)).mul(decay)), FUR_MOTION_LIMIT);
      const velocity = bound(prior.zw.sub(v.mul(rate.mul(DT))).mul(decay), 3);
      values.element(i.add(uint(2))).assign(vec4(prior.xy, 0, 0));
      values.element(i).assign(vec4(offset, velocity));
    })().compute(2);
    compute.registerTsl(id, kernel, REGIONAL_GUIDE_BYTES);
  }

  /** No readback, fence, allocation, or time-step inference. Call once per
   * consecutive accepted simulation tick. Queue ordering is owned by AR-01. */
  advance(tick: number, input: FurMotionForcing): boolean {
    if (!Number.isSafeInteger(tick) || tick !== this.tick + 1 ||
        ![...input.short, ...input.long, input.shortRate, input.longRate].every(Number.isFinite) ||
        Math.hypot(...input.short) > FUR_MOTION_LIMIT + 1e-9 ||
        Math.hypot(...input.long) > FUR_MOTION_LIMIT + 1e-9 ||
        input.shortRate <= 0 || input.shortRate > 16 || input.longRate <= 0 || input.longRate > 8) return false;
    this.targets.value.set(...input.short, ...input.long);
    this.rates.value.set(input.shortRate, input.longRate);
    this.compute.submitTsl(this.id);
    this.tick = tick;
    return true;
  }
  get committedTick(): number { return this.tick; }
}
