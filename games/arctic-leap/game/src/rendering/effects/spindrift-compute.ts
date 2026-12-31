import { Vector2, Vector4 } from 'three';
import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, float, fract, instanceIndex, max, smoothstep, storage, uniform, vec2, vec4 } from 'three/tsl';
import type { NativeCompute } from '../native-compute';
import { snowfallGust } from './snowfall-wind';
import { edgeInfo, FLOE_SHAPES, type FloeModel } from '../../simulation/shapes';

/** A conservative support disk inside the existing convex collision outline.
 * Reserve space for soft sprite edges. This is a cosmetic flat-top
 * approximation, not a terrain height query or new collision geometry. */
export function spindriftRadius(model: FloeModel): number {
  return Math.max(0, edgeInfo(FLOE_SHAPES[model].outline, 0, 0).inset - 0.3);
}

/** Native-only low snow transport on one selected ice floe. Each slot
 * stores world xyz and opacity, regenerated from absolute game time.
 * No host particle updates, per-frame allocations or readback. */
export function createSpindrift(compute: NativeCompute, capacity: number) {
  const limits = compute.capabilities, bytes = capacity * 16;
  if (!Number.isSafeInteger(capacity) || capacity < 1 ||
      bytes > limits.maxStorageBufferBindingSize || bytes > limits.maxBufferSize ||
      Math.ceil(capacity / 64) > limits.maxComputeWorkgroupsPerDimension)
    throw new RangeError('Invalid spindrift capacity');
  const attribute = new StorageBufferAttribute(new Float32Array(capacity * 4), 4);
  const output = storage(attribute, 'vec4'), input = storage(attribute, 'vec4').toReadOnly();
  const support = uniform(new Vector4()); // center x, top y, center z, radius
  const time = uniform(0), gust = uniform(new Vector2());
  const kernel = Fn(() => {
    const index = float(instanceIndex).add(1);
    const hash = (factor: number) => fract(index.mul(factor).sin().mul(43758.5453));
    const radius = max(support.w, 0.001), span = radius.mul(2);
    const rate = hash(37.719).mul(1.4).add(1.2);
    const flow = vec2(0.928, 0.371).mul(time.mul(rate)).add(gust.mul(1.4));
    const offset = fract(vec2(hash(12.9898), hash(78.233)).add(flow.div(span)))
      .sub(0.5).mul(span);
    // Fade before crossing the support boundary: recycled slots cannot
    // pop across the visible ice disk or appear above open water.
    const edge = float(1).sub(smoothstep(radius.mul(0.75), radius, offset.length()));
    const height = hash(93.989).mul(0.12).add(0.06);
    const pulse = time.mul(2.1).add(index.mul(0.71)).sin().mul(0.15).add(0.85);
    const alpha = edge.mul(pulse).mul(0.48).mul(smoothstep(0, 0.1, support.w));
    output.element(instanceIndex).assign(vec4(support.x.add(offset.x), support.y.add(height), support.z.add(offset.y), alpha));
  })().compute(capacity, [64]);
  compute.registerTsl('ar10-spindrift', kernel, bytes);
  let lastTime: number | undefined;
  return {
    capacity, bytes, sample: input.element(instanceIndex), storageAttribute: attribute,
    prepare(seconds: number, x = 0, y = 0, z = 0, radius = 0) {
      const t = Math.fround(seconds);
      x = Math.fround(x); y = Math.fround(y); z = Math.fround(z); radius = Math.fround(radius);
      if (!Number.isFinite(t) || t < 0 || !Number.isFinite(x) || !Number.isFinite(y) ||
          !Number.isFinite(z) || !Number.isFinite(radius) || radius < 0)
        throw new RangeError('Invalid spindrift support/time');
      const p = support.value;
      if (lastTime === t && p.x === x && p.y === y && p.z === z && p.w === radius) return;
      p.set(x, y, z, radius);
      time.value = t;
      snowfallGust(t, gust.value);
      compute.submitTsl('ar10-spindrift');
      lastTime = t;
    },
  };
}

export type Spindrift = ReturnType<typeof createSpindrift>;
