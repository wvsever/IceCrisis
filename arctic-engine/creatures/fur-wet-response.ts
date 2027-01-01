import { Vector3 } from 'three';
import type { Node } from 'three/webgpu';
import { vec4 } from 'three/tsl';

/** Artistic parameters, not measured fibre mechanics. Wet locks oscillate
 * more slowly and lose motion faster, approximating additional water mass
 * and adhesion. The damped angular rate remains strictly positive. */
export const WET_FUR = Object.freeze({ swing: 13, calm: 5, wetSlow: 0.28, wetDamping: 3, clumpGain: 0.55, maxOffset: 0.6 });

/** Additional rest-space tip attraction, not a second groom. Zero authored
 * cohesion yields zero offset; clump centres pass through unchanged at caller. */
export function wetClumpOffset(dry: Vector3, target: Vector3, cohesion: number): Vector3 {
  const c = WET_FUR;
  return target.clone().sub(dry).multiplyScalar(c.clumpGain * Math.max(0, Math.min(1, cohesion))).clampLength(0, c.maxOffset);
}

/** Exact transition for a constant goal and moisture over one interval.
 * x'' + 2 calm x' + (swing² + calm²)x = 0. */
export function wetSpring(seconds: number, moisture: number): [number, number, number, number] {
  const c = WET_FUR, wet = Math.max(0, Math.min(1, moisture));
  const w = c.swing * (1 - c.wetSlow * wet), k = c.calm + c.wetDamping * wet;
  const e = Math.exp(-k * seconds), a = Math.cos(w * seconds), b = Math.sin(w * seconds);
  return [e * (a + k / w * b), e * b / w, -e * (w + k * k / w) * b, e * (a - k / w * b)];
}

type F = Node<'float'>;
/** Same transition on each GPU lock, using its local coat moisture. */
export function wetSpringNode(seconds: F, moisture: F) {
  const c = WET_FUR, wet = moisture.clamp(0, 1);
  const w = wet.mul(-c.wetSlow).add(1).mul(c.swing).toVar(), k = wet.mul(c.wetDamping).add(c.calm).toVar();
  const e = k.mul(seconds).negate().exp().toVar(), angle = w.mul(seconds).toVar();
  const a = angle.cos(), b = angle.sin(), ratio = k.div(w);
  return vec4(e.mul(a.add(ratio.mul(b))), e.mul(b).div(w),
    e.negate().mul(w.add(k.mul(k).div(w))).mul(b), e.mul(a.sub(ratio.mul(b)))).toVar();
}
