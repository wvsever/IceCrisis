import { Vector4 } from 'three';
import { StorageBufferAttribute } from 'three/webgpu';
import { Fn, If, float, fract, instanceIndex, mix, step, storage, uint, uniform, vec4 } from 'three/tsl';
import type { NativeCompute } from '../native-compute';

/** Four vec4 rows per particle, matching the existing airborne material.
 * The CPU allocates one contiguous logical ring range per event, not per
 * particle. The GPU initializes every selected slot and overwrites oldest
 * slots on wrap. No GPU readback, atomics or per-particle CPU allocation.
 */
export function createComputeBursts(compute: NativeCompute, capacity: number) {
  const limits = compute.capabilities;
  const bytes = capacity * 64;
  if (!Number.isSafeInteger(capacity) || capacity < 1 ||
      bytes > limits.maxStorageBufferBindingSize || bytes > limits.maxBufferSize ||
      Math.ceil(capacity / 64) > limits.maxComputeWorkgroupsPerDimension)
    throw new RangeError('Invalid native burst capacity');
  const attribute = new StorageBufferAttribute(new Float32Array(capacity * 16), 4);
  const output = storage(attribute, 'vec4');
  const input = storage(attribute, 'vec4').toReadOnly();
  const event = uniform(new Vector4()); // x, support y, z, time
  const shape = uniform(new Vector4()); // mode, yaw/radius, along/force, seed
  const range = uniform(new Vector4()); // start, count, unused, unused
  const kernel = Fn(() => {
    const i = instanceIndex;
    If(i.lessThan(uint(range.y)), () => {
      const row = i.add(uint(range.x)).mod(uint(capacity)).mul(uint(4));
      If(shape.x.equal(0), () => {
        output.element(row).assign(vec4(0));
        output.element(row.add(uint(1))).assign(vec4(0));
        output.element(row.add(uint(2))).assign(vec4(0));
        output.element(row.add(uint(3))).assign(vec4(0));
      }).Else(() => {
        const seed = float(i).add(1).add(shape.w.mul(0.731));
        const random = (n: number) => fract(seed.mul(n).sin().mul(43758.5453));
        const angle = random(12.9898).mul(2 * Math.PI);
        const sn = angle.sin(), cs = angle.cos();
        const water = step(1.5, shape.x);
        const powder = float(1).sub(step(0.5, float(i.mod(uint(3)))));
        const spray = float(1).sub(step(0.35, random(78.233)));
        const soft = mix(powder, spray, water);
        const yawSin = shape.y.sin(), yawCos = shape.y.cos();
        const snowX = yawSin.mul(cs).mul(0.42).add(yawCos.mul(sn).mul(0.24));
        const snowZ = yawCos.mul(cs).mul(0.42).sub(yawSin.mul(sn).mul(0.24));
        const radius = shape.y.mul(random(37.719).mul(0.45).add(0.55));
        const x = event.x.add(mix(snowX, sn.mul(radius), water));
        const z = event.z.add(mix(snowZ, cs.mul(radius), water));
        const y = mix(event.y.add(mix(0.02, 0.1, soft)), mix(0.01, 0.02, soft), water);
        const out = random(43.27).mul(1.8).add(1);
        const snowVx = yawSin.mul(cs).add(yawCos.mul(sn)).mul(out).add(yawSin.mul(shape.z));
        const snowVz = yawCos.mul(cs).sub(yawSin.mul(sn)).mul(out).add(yawCos.mul(shape.z));
        const waterOut = random(19.73).mul(1.9).add(0.7).mul(shape.z);
        const vx = mix(snowVx.mul(mix(1, 1.8, soft)), sn.mul(waterOut), water);
        const vz = mix(snowVz.mul(mix(1, 1.8, soft)), cs.mul(waterOut), water);
        const vy = mix(mix(random(51.31).mul(1.9).add(1), random(51.31).add(0.7), soft),
          mix(random(51.31).mul(2.6).add(3), random(51.31).mul(2).add(1.3), soft).mul(shape.z), water);
        const birth = event.w.add(random(29.13).mul(0.05));
        const life = mix(mix(0.55, 0.65, soft), mix(1.1, 0.38, soft), water);
        const size = mix(mix(random(93.989).mul(0.055).add(0.03), 0.16, soft),
          mix(random(93.989).mul(0.024).add(0.012), shape.z.mul(0.14), soft), water);
        const end = mix(size.mul(0.8), size.mul(2.6), soft);
        const kind = mix(soft.add(1), soft.mul(3), water);
        const opacity = mix(1, mix(0.65, 0.8, water), soft);
        const drag = mix(mix(1.4, 7, soft), mix(0.35, 1.8, soft), water);
        output.element(row).assign(vec4(x, y, z, birth));
        output.element(row.add(uint(1))).assign(vec4(vx, vy, vz, life));
        output.element(row.add(uint(2))).assign(vec4(size, end, kind, opacity));
        output.element(row.add(uint(3))).assign(vec4(event.y.mul(float(1).sub(water)), drag, angle, 0));
      });
    });
  })().compute(capacity, [64]);
  compute.registerTsl('ar10-bursts', kernel, bytes);
  let next = 0, sequence = 0, until = -Infinity, events = 0, emitted = 0, overwritten = 0;
  const renderRow = instanceIndex.mul(uint(4));
  function spawn(mode: number, x: number, y: number, z: number, time: number, count: number, a: number, b: number) {
    if (!Number.isInteger(count) || count < 0 || ![x, y, z, time, a, b].every(Number.isFinite) || time < 0)
      throw new RangeError('Invalid burst event');
    if (!count) return;
    const n = Math.min(count, capacity);
    event.value.set(x, y, z, time);
    shape.value.set(mode, a, b, sequence);
    range.value.set(next, n, 0, 0);
    compute.submitTsl('ar10-bursts');
    next = (next + n) % capacity;
    sequence = (sequence + 1) % 65536;
    until = Math.max(until, time + 1.2);
    overwritten += Math.max(0, Math.min(n, emitted + n - capacity));
    emitted += n; events++;
  }
  return {
    capacity, bytes,
    /** Qualification only: never read this back in the frame loop. */
    storageAttribute: attribute,
    from: input.element(renderRow), go: input.element(renderRow.add(uint(1))),
    look: input.element(renderRow.add(uint(2))), more: input.element(renderRow.add(uint(3))),
    snow(x: number, y: number, z: number, time: number, count: number, yaw: number, along: number) {
      spawn(1, x, y, z, time, count, yaw, along);
    },
    splash(x: number, z: number, time: number, count: number, radius: number, force: number) {
      spawn(2, x, 0, z, time, count, radius, force);
    },
    reset() {
      shape.value.set(0, 0, 0, 0);
      range.value.set(0, capacity, 0, 0);
      compute.submitTsl('ar10-bursts');
      next = sequence = events = emitted = overwritten = 0;
      until = -Infinity;
    },
    busy(time: number) { return time < until; },
    snapshot() { return { capacity, bytes, next, events, emitted, overwritten }; },
  };
}

export type ComputeBursts = ReturnType<typeof createComputeBursts>;
