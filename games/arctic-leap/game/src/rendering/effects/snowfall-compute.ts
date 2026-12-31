import { Vector2 } from 'three';
import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, float, fract, instanceIndex, storage, uniform, vec3, vec4 } from 'three/tsl';
import type { NativeCompute } from '../../../../../../arctic-engine/gpu/compute/native-compute.ts';
import { snowLayer } from './snowfall-layers';
import { snowfallGust } from './snowfall-wind';

/** Experimental session-owned ambient particle workload. The storage contains
 * GPU-generated world-space periodic positions (xyz, metres) and size (w).
 * It is rebuilt analytically from absolute game time: no delta integration,
 * host particle updates, per-frame allocation or readback. The renderer
 * wraps this field relative to the camera. This is not a general event pool.
 */
export function createComputeSnowfall(compute: NativeCompute, capacity: number) {
  if (!Number.isSafeInteger(capacity) || capacity < 1 ||
      capacity > Math.floor(compute.capabilities.maxStorageBufferBindingSize / 16) ||
      Math.ceil(capacity / 64) > compute.capabilities.maxComputeWorkgroupsPerDimension)
    throw new RangeError('Invalid native snowfall capacity');
  const bytes = capacity * 16;
  const attribute = new StorageBufferAttribute(new Float32Array(capacity * 4), 4);
  const output = storage(attribute, 'vec4');
  const input = storage(attribute, 'vec4').toReadOnly();
  const time = uniform(0), gust = uniform(new Vector2()), storm = uniform(0);
  const kernel = Fn(() => {
    const index = float(instanceIndex).add(1);
    // Stateless cosmetic seed per slot. Replay qualification is within one
    // adapter/backend; transcendental rounding may vary across GPUs.
    const hash = (factor: number) => fract(index.mul(factor).sin().mul(43758.5453));
    const seed = vec3(hash(12.9898), hash(78.233), hash(37.719));
    const { box, near } = snowLayer();
    // Many small flakes and a few large ones, as in nature.
    const large = hash(93.989), size = large.mul(large).mul(large).mul(0.007).add(0.0045).mul(near.mul(-0.3).add(1));
    const own = fract(seed.x.mul(7.31).add(seed.z.mul(3.17)));
    const windScale = storm.mul(5).add(1);
    const drift = vec3(0.45, 0, 0.18).mul(own.mul(0.6).add(0.8)).mul(windScale)
      .sub(vec3(0, own.mul(0.5).add(0.55), 0));
    const sway = vec3(time.mul(own.add(0.7)).add(own.mul(40)).sin(), 0,
      time.mul(float(0.9).sub(own.mul(0.4))).add(own.mul(17)).cos()).mul(0.22);
    const wind = vec3(gust.x, 0, gust.y).mul(own.mul(0.30).add(0.85)).mul(storm.mul(2).add(1));
    const world = seed.mul(box).add(drift.mul(time)).add(sway).add(wind);
    output.element(instanceIndex).assign(vec4(fract(world.div(box)).mul(box), size));
  })().compute(capacity, [64]);
  compute.registerTsl('ar10-snowfall', kernel, bytes);
  let lastTime: number | undefined;
  return {
    capacity, bytes, storm,
    /** Fixed scenario severity, not a continuous weather transition. */
    setStorm(severity: number) {
      if (!Number.isFinite(severity) || severity < 0 || severity > 1) throw new RangeError('Invalid storm severity');
      const s = Math.fround(severity);
      if (s !== storm.value) { storm.value = s; lastTime = undefined; }
    },
    sample: input.element(instanceIndex),
    /** Must run outside render encoding, before any consumer of the storage. */
    prepare(seconds: number) {
      const t = Math.fround(seconds);
      if (!Number.isFinite(t) || t < 0) throw new RangeError('Invalid snowfall time');
      if (t === lastTime) return;
      time.value = t;
      snowfallGust(t, gust.value);
      compute.submitTsl('ar10-snowfall');
      lastTime = t;
    },
  };
}

export type ComputeSnowfall = ReturnType<typeof createComputeSnowfall>;
