import { Vector4 } from 'three';
import { StorageBufferAttribute, type Node } from 'three/webgpu';
import { Fn, If, exp, float, floor, fract, instanceIndex, max, min, mix, select, smoothstep, step, storage, uint, uniform, vec2, vec4 } from 'three/tsl';
import type { NativeCompute } from '../../../../../../arctic-engine/gpu/compute/native-compute.ts';
import { BURST, BURST_SECONDS, PULL } from './burst-kinds';
import { ICE_PLANES } from './ice-planes';

type Float = Node<'float'>;
const MODE = { clear: 0, snow: 1, splash: 2, pour: 3, shake: 4, breath: 5 } as const;

/** Four vec4 rows per particle: place and birth; velocity and life; size at the start and end, kind and opacity; ground, drag, turn, age at which it comes down.
 * The CPU allocates one contiguous logical ring range per event, not per
 * particle. The GPU initializes every selected slot and overwrites oldest
 * slots on wrap. No GPU readback, atomics or per-particle CPU allocation.
 * Each particle also works out once where it comes down: on the ice or in the water. Its whole way is then a closed function of the game time.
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
  const range = uniform(new Vector4()); // start, count, force or seconds, unused
  /** The ice that particles of the next events can fall on, and its height; no ice at a negative height. */
  const planes = Array.from({ length: ICE_PLANES }, () => new Vector4(0, 0, 1, 0)), sides = planes.map((p) => uniform(p));
  const iceTop = uniform(-1);
  const kernel = Fn(() => {
    const i = instanceIndex;
    If(i.lessThan(uint(range.y)), () => {
      const row = i.add(uint(range.x)).mod(uint(capacity)).mul(uint(4));
      const from = vec4(0).toVar(), go = vec4(0).toVar(), look = vec4(0).toVar(), more = vec4(0).toVar();
      If(shape.x.greaterThan(0.5), () => {
        // The first particles of an event lie behind the others, so the wide soft ones come first.
        const place = float(i).add(0.5).div(range.y), force = shape.z;
        // Shadows on the snow use the numbers of the powder that throws them.
        const shades = floor(range.y.mul(0.05)), snowing = shape.x.lessThan(1.5);
        const seed = float(i).add(1).add(select(snowing.and(float(i).lessThan(shades)), shades, float(0))).add(shape.w.mul(0.731));
        const random = (n: number) => fract(seed.mul(n).sin().mul(43758.5453)).toVar();
        const once = (n: number) => fract(shape.w.add(1).mul(n).sin().mul(9173.71)).mul(2 * Math.PI).toVar();
        const a = random(12.9898), b = random(78.233), c = random(37.719), d = random(43.27), e = random(19.73);
        const angle = a.mul(2 * Math.PI), sn = angle.sin().toVar(), cs = angle.cos().toVar(), own = b.mul(0.98);
        more.assign(vec4(event.y, 1, angle, 0));
        If(shape.x.equal(MODE.snow), () => {
          const strength = range.z, sin = shape.y.sin(), cos = shape.y.cos();
          // A landing presses the snow out from under four paws, a step from under one.
          const paws = step(0.55, strength), left = mix(-0.14, 0.14, step(0.5, fract(e.mul(2)))), ahead = mix(-0.2, 0.3, step(0.5, e));
          const fingers = angle.mul(5).add(once(3.1)).sin().mul(0.6).add(angle.mul(11).add(once(5.7)).sin().mul(0.4)).mul(0.5).add(0.5).toVar();
          const out = strength.mul(d.mul(d).mul(2.6).add(0.7)).mul(fingers.mul(0.7).add(0.5)).toVar();
          const dirX = sin.mul(cs).add(cos.mul(sn)).toVar(), dirZ = cos.mul(cs).sub(sin.mul(sn)).toVar();
          const spread = c.mul(0.09).add(0.05);
          from.assign(vec4(
            event.x.add(paws.mul(sin.mul(ahead).add(cos.mul(left)))).add(dirX.mul(spread)), event.y.add(0.015),
            event.z.add(paws.mul(cos.mul(ahead).sub(sin.mul(left)))).add(dirZ.mul(spread)), event.w.add(c.mul(0.05))));
          const push = vec2(sin, cos).mul(force);
          If(place.lessThan(0.17), () => {
            const speed = d.mul(2.8).add(1.6).mul(strength.mul(0.8).add(0.2));
            go.assign(vec4(dirX.mul(speed).add(push.x.mul(1.6)), e.mul(e).mul(e).mul(2.2).add(0.12).mul(strength), dirZ.mul(speed).add(push.y.mul(1.6)), c.mul(1.0).add(0.75).mul(strength.mul(0.5).add(0.5))));
            look.assign(vec4(c.mul(0.07).add(0.07).mul(strength.mul(0.6).add(0.4)), b.mul(0.38).add(0.26).mul(strength.mul(0.6).add(0.4)), own.add(BURST.powder), mix(float(0.92), float(0.5), e)));
            more.y.assign(4.5);
            If(float(i).lessThan(shades), () => { look.z.assign(own.add(BURST.shade)); });
          }).ElseIf(place.lessThan(0.30), () => {
            go.assign(vec4(dirX.mul(out).mul(0.8).add(push.x), strength.mul(b.mul(1.7).add(0.8)), dirZ.mul(out).mul(0.8).add(push.y), 1));
            const size = c.pow(5).mul(0.042).add(c.mul(0.010)).add(0.006).mul(strength.mul(0.5).add(0.5));
            look.assign(vec4(size, size, own.add(BURST.chunk), 1));
            more.y.assign(0.9);
          }).Else(() => {
            go.assign(vec4(dirX.mul(out).mul(1.25).add(push.x), strength.mul(b.mul(b).mul(2.3).add(0.35)), dirZ.mul(out).mul(1.25).add(push.y), 1));
            const size = c.mul(c).mul(0.010).add(0.004);
            look.assign(vec4(size, size, own.add(BURST.grain), 1));
            more.y.assign(e.mul(2.5).add(1.8));
          });
        }).ElseIf(shape.x.equal(MODE.splash), () => {
          const radius = shape.y, body = smoothstep(0.2, 0.4, radius);
          more.x.assign(0);
          // The crown: water beside each other leaves nearly alike, so it rises as one wall that tears into fingers. `late` is what follows the tip of a finger.
          const uneven = angle.mul(2).add(once(3.1)).sin().mul(0.22).add(angle.mul(3).add(once(5.7)).sin().mul(0.16)).add(0.64);
          const finger = angle.mul(mix(float(7), float(15), body)).add(angle.mul(4).add(once(7.3)).sin().mul(1.1)).add(once(9.1)).sin().mul(0.5).add(0.5).toVar();
          const late = c.mul(0.95), rough = d.sub(0.5);
          // Some drops have torn off already and fly on their own, ahead of the wall and around it.
          const single = step(0.68, b).mul(step(0.105, place));
          const up = force.mul(uneven.mul(3.4).add(2.2)).mul(finger.mul(finger).mul(0.62).add(0.38)).mul(float(1).sub(late.mul(0.62))).mul(rough.mul(single.mul(0.9).add(0.22)).add(1)).toVar();
          const away = force.mul(mix(float(0.75), float(1.35), body)).mul(late.mul(0.35).add(0.8)).mul(fract(d.mul(13)).sub(0.5).mul(single.mul(1.1).add(0.45)).add(1).add(single.mul(0.22))).toVar();
          from.assign(vec4(event.x.add(sn.mul(radius).mul(e.mul(0.18).add(0.86))), 0.01, event.z.add(cs.mul(radius).mul(e.mul(0.18).add(0.86))), event.w.add(late.mul(mix(float(0.04), float(0.10), body)))));
          If(place.lessThan(0.03), () => {
            go.assign(vec4(sn.mul(away).mul(1.3), up.mul(0.55), cs.mul(away).mul(1.3), d.mul(0.8).add(0.7)));
            look.assign(vec4(radius.mul(0.35), radius.mul(b.mul(0.7).add(0.9)), own.add(BURST.mist), mix(float(0.04), float(0.06), body)));
            more.y.assign(2.6);
          }).ElseIf(place.lessThan(0.105), () => {
            // Its thin wall, which tears while it rises.
            go.assign(vec4(sn.mul(away), up.mul(0.95), cs.mul(away), d.mul(0.24).add(0.22)));
            look.assign(vec4(radius.mul(e.mul(0.10).add(0.10)), radius.mul(e.mul(0.18).add(0.24)), own.add(BURST.sheet), 0.42));
            more.y.assign(0.9);
          }).ElseIf(place.greaterThan(mix(float(2), float(0.82), body)), () => {
            // The hole in the water closes a moment later and throws up a jet from its middle.
            const behind = late, thin = d.mul(0.06).add(0.01).mul(behind.mul(1.6).add(0.6)), wide = b.mul(b).mul(0.42).add(0.03);
            go.assign(vec4(sn.mul(wide), force.mul(4.5).mul(float(1).sub(behind.mul(0.75))).mul(b.mul(-0.12).add(1)), cs.mul(wide), 1));
            from.assign(vec4(event.x.add(sn.mul(thin)), 0, event.z.add(cs.mul(thin)), event.w.add(0.24).add(behind.mul(0.2))));
            const size = e.pow(4).mul(0.012).add(e.mul(0.004)).add(0.002);
            look.assign(vec4(size, size, own.add(BURST.drop), 1));
            more.y.assign(0.3);
            // Below its tip it is still one body of water.
            If(place.greaterThan(0.988), () => { go.w.assign(d.mul(0.2).add(0.45)); look.assign(vec4(0.05, 0.13, own.add(BURST.sheet), 0.42)); });
          }).Else(() => {
            go.assign(vec4(sn.mul(away), up, cs.mul(away), 1));
            // Nearly all drops are a few millimetres small, and only one in many is large.
            const size = e.pow(5).mul(mix(float(0.006), float(0.011), body)).add(e.mul(0.003)).add(0.0018);
            look.assign(vec4(size, size, own.add(BURST.drop), 1));
            // Fine drops are slowed down by the air, large ones hardly.
            more.y.assign(mix(float(1.5), float(0.35), e));
          });
        }).ElseIf(shape.x.equal(MODE.pour), () => {
          // Water runs off a coat in strings: every sixth of a burst leaves from about the same hair.
          const string = floor(float(i).div(6)).add(shape.w.mul(0.731)).add(1), pick = (n: number) => fract(string.mul(n).sin().mul(43758.5453));
          const sin = shape.y.sin(), cos = shape.y.cos(), side = mix(float(-1), float(1), step(0.5, pick(17.17))).toVar();
          const length = pick(12.9898).sub(0.5).mul(0.76).add(force.mul(0.16)), width = side.mul(mix(float(0.08), float(0.17), pick(31.7)));
          const outward = side.mul(force).mul(b.mul(0.35).add(0.1));
          from.assign(vec4(event.x.add(sin.mul(length)).add(cos.mul(width)), event.y.add(mix(float(0.2), mix(float(0.38), float(0.52), force), pick(5.31))),
            event.z.add(cos.mul(length)).sub(sin.mul(width)), event.w.add(a.mul(range.z))));
          go.assign(vec4(c.sub(0.5).mul(0.12).add(cos.mul(outward)), force.mul(-0.5), d.sub(0.5).mul(0.12).sub(sin.mul(outward)), 1));
          const size = e.mul(e).mul(0.006).add(0.003).mul(force.mul(0.6).add(1));
          look.assign(vec4(size, size, own.add(BURST.drop), 1));
          more.assign(vec4(0, 0.4, angle, 0));
          If(b.lessThan(force.sub(0.2).mul(0.22)), () => {
            go.w.assign(0.34);
            look.assign(vec4(0.05, 0.13, own.add(BURST.sheet), 0.7));
          });
        }).ElseIf(shape.x.equal(MODE.shake), () => {
          // Thrown off along the turn of the body, the faster the further from its middle.
          const sin = shape.y.sin(), cos = shape.y.cos(), side = force.sign(), strength = force.abs();
          const length = c.sub(0.5).mul(0.8), high = d.mul(1.5).sub(0.35), reach = b.mul(b).mul(2.2).add(0.9).mul(strength);
          const width = side.mul(high.cos().mul(0.2)), outward = side.mul(reach).mul(high.cos().mul(0.8).add(0.3)), forward = e.sub(0.5).mul(0.7);
          from.assign(vec4(event.x.add(sin.mul(length)).add(cos.mul(width)), event.y.add(0.42).add(high.sin().mul(0.18)),
            event.z.add(cos.mul(length)).sub(sin.mul(width)), event.w.add(a.mul(0.05))));
          go.assign(vec4(cos.mul(outward).add(sin.mul(forward)), reach.mul(high.sin().mul(0.9).add(0.35)), cos.mul(forward).sub(sin.mul(outward)), 1));
          const size = e.mul(e).mul(e).mul(0.007).add(0.002);
          look.assign(vec4(size, size, own.add(BURST.drop), 1));
          more.assign(vec4(0, mix(float(2.6), float(0.6), e), angle, 0));
          If(place.lessThan(0.05), () => {
            go.w.assign(0.6);
            look.assign(vec4(0.08, 0.34, own.add(BURST.mist), 0.10));
          });
        }).Else(() => {
          // One breath leaves the mouth as a short stream that spreads, slows down and rises.
          const sin = shape.y.sin(), cos = shape.y.cos(), order = place, push = mix(float(1.25), float(0.5), order);
          const birth = order.mul(0.38);
          from.assign(vec4(event.x.add(sin.mul(birth).mul(force)), event.y, event.z.add(cos.mul(birth).mul(force)), event.w.add(birth)));
          go.assign(vec4(sin.mul(push.add(force)).add(sn.mul(0.12)), b.sub(0.6).mul(0.22), cos.mul(push.add(force)).add(cs.mul(0.12)), c.mul(0.7).add(1.0)));
          look.assign(vec4(0.05, d.mul(0.16).add(0.24), own.add(BURST.breath), 0.30));
          more.assign(vec4(0, 2.6, angle, 0));
        });
        // Where does it come down? With drag, the way down is found in a few steps that approach from the late side only.
        const kind = floor(look.z), solid = kind.lessThan(BURST.powder - 0.5).or(kind.equal(BURST.grain));
        If(solid, () => {
          const k = more.y, last = float(PULL.heavy).div(k), slow = (t: Float) => float(1).sub(exp(k.mul(t).negate())).div(k);
          const down = (ground: Float) => {
            const t = from.y.sub(ground).add(go.y.add(last).div(k)).div(last).toVar();
            for (let n = 0; n < 6; n++) {
              const high = from.y.sub(ground).add(go.y.add(last).mul(slow(t))).sub(last.mul(t));
              const falling = go.y.add(last).mul(exp(k.mul(t).negate())).sub(last);
              t.assign(max(t.sub(high.div(min(falling, -0.01))), 0));
            }
            return t;
          };
          const reaches = go.y.greaterThan(0).or(from.y.greaterThan(iceTop)), onIce = down(max(iceTop, 0)).toVar(), at = from.xz.add(go.xz.mul(slow(onIce)));
          const highest = from.y.add(select(go.y.greaterThan(0), go.y.div(k).sub(last.div(k).mul(go.y.div(last).add(1).log())), float(0)));
          const inside = sides.map((s) => at.x.mul(s.x).add(at.y.mul(s.y)).add(s.z) as Float).reduce((least, s) => min(least, s) as Float);
          If(iceTop.greaterThan(0).and(reaches).and(highest.greaterThan(iceTop)).and(inside.greaterThan(0)), () => {
            more.x.assign(iceTop); more.w.assign(onIce);
          }).Else(() => { more.x.assign(0); more.w.assign(down(float(0))); });
          // A drop leaves a ring on the water, snow lies for a moment, and the rest is gone.
          const after = select(kind.equal(BURST.drop), select(more.x.greaterThan(0), float(0), step(0.8, fract(own.mul(7.7))).mul(0.6)),
            select(kind.equal(BURST.chunk), own.mul(0.7).add(0.5), float(0.12)));
          go.w.assign(min(more.w.add(after), 2.3));
        });
      });
      output.element(row).assign(from);
      output.element(row.add(uint(1))).assign(go);
      output.element(row.add(uint(2))).assign(look);
      output.element(row.add(uint(3))).assign(more);
    });
  })().compute(capacity, [64]);
  compute.registerTsl('ar10-bursts', kernel, bytes);
  let next = 0, used = 0, filled = 0, sequence = 0, until = -Infinity, events = 0, emitted = 0, overwritten = 0;
  const renderRow = instanceIndex.mul(uint(4));
  function spawn(mode: number, x: number, y: number, z: number, time: number, count: number, a: number, b: number, c = 0) {
    if (!Number.isInteger(count) || count < 0 || ![x, y, z, time, a, b, c].every(Number.isFinite) || time < 0)
      throw new RangeError('Invalid burst event');
    if (!count) return;
    // Nothing is left of earlier events: start again at the front, so that few quads have to be drawn.
    if (time >= until) next = used = filled = 0;
    const n = Math.min(count, capacity);
    event.value.set(x, y, z, time);
    shape.value.set(mode, a, b, sequence);
    range.value.set(next, n, c, 0);
    compute.submitTsl('ar10-bursts');
    overwritten += Math.max(0, Math.min(n, filled + n - capacity));
    filled = Math.min(capacity, filled + n);
    used = Math.min(capacity, Math.max(used, next + n));
    next = (next + n) % capacity;
    sequence = (sequence + 1) % 4096;
    until = Math.max(until, time + BURST_SECONDS);
    emitted += n; events++;
  }
  return {
    capacity, bytes,
    /** Qualification only: never read this back in the frame loop. */
    storageAttribute: attribute,
    from: input.element(renderRow), go: input.element(renderRow.add(uint(1))),
    look: input.element(renderRow.add(uint(2))), more: input.element(renderRow.add(uint(3))),
    /** The ice near the next events. `fill` sets the planes of its outline; without it everything falls into the water. */
    ice(top: number, fill?: (planes: readonly Vector4[]) => void) { iceTop.value = fill ? top : -1; fill?.(planes); },
    /** `force` is 1 for a landing and less for a step. */
    snow(x: number, y: number, z: number, time: number, count: number, yaw: number, along: number, force = 1) {
      spawn(MODE.snow, x, y, z, time, count, yaw, along, force);
    },
    splash(x: number, z: number, time: number, count: number, radius: number, force: number) {
      spawn(MODE.splash, x, 0, z, time, count, radius, force);
    },
    /** Water that runs off a coat in the next `seconds`. `strength` goes from 0, dripping, to 1. */
    pour(x: number, y: number, z: number, time: number, count: number, yaw: number, strength: number, seconds: number) {
      spawn(MODE.pour, x, y, z, time, count, yaw, strength, seconds);
    },
    /** One turn of a shaking body. The sign of `strength` is the side. */
    shake(x: number, y: number, z: number, time: number, count: number, yaw: number, strength: number) {
      spawn(MODE.shake, x, y, z, time, count, yaw, strength);
    },
    breath(x: number, y: number, z: number, time: number, count: number, yaw: number, speed: number) {
      spawn(MODE.breath, x, y, z, time, count, yaw, speed);
    },
    reset() {
      shape.value.set(MODE.clear, 0, 0, 0);
      range.value.set(0, capacity, 0, 0);
      compute.submitTsl('ar10-bursts');
      next = used = filled = sequence = events = emitted = overwritten = 0;
      until = -Infinity;
    },
    busy(time: number) { return time < until; },
    /** Quads that can hold something alive. */
    get used() { return used; },
    snapshot() { return { capacity, bytes, next, events, emitted, overwritten }; },
  };
}

export type ComputeBursts = ReturnType<typeof createComputeBursts>;
