/** DEV candidate: finite, world-space cloud layer in metres. No textures, history or GPU allocations.
 * The older direction-anchored cloud slab motivated bounded midpoint quadrature; here the
 * actual ray length and a shared advected density field determine extinction. */
import type { Node } from 'three/webgpu';
import { exp, float, Fn, mix, mx_fractal_noise_float, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { forwardScatter } from '../tsl/haze.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;
export const CLOUD_LAYER = Object.freeze({ base: 650, top: 1600, reach: 16000, steps: 12, extinction: 0.002 });

/** Horizontal wind displacement is supplied in metres, not implicit time or camera-relative noise. */
export function cloudDensity(at: Vec3, displacement: Vec2, cover: Float): Float {
  const y = at.y.sub(CLOUD_LAYER.base).div(CLOUD_LAYER.top - CLOUD_LAYER.base).toVar();
  const envelope = smoothstep(0, 0.18, y).mul(smoothstep(0, 0.25, y.oneMinus())).toVar();
  const xz = at.xz.sub(displacement).div(1450).toVar();
  const q = vec3(xz.x, y.mul(1.7), xz.y);
  const noise = (mx_fractal_noise_float(q, 3, 2.03, 0.52) as unknown as Float).mul(0.5).add(0.5);
  const threshold = mix(0.57, 0.34, cover.clamp(0, 1));
  return smoothstep(threshold, threshold.add(0.2), noise).mul(envelope) as Float;
}

/** Front-to-back Beer–Lambert segment opacity, independent of sample count at constant density. */
export function cloudSegment(density: Float, metres: Float): Float {
  return exp(density.max(0).mul(metres.max(0)).mul(-CLOUD_LAYER.extinction)).oneMinus();
}

/** Premultiplied linear radiance and opacity. The caller composites once, before exposure.
 * Upward unit rays only; grazing paths have bounded reach and fade into the existing horizon.
 * A single displaced density sample approximates sunlight occlusion, not a full light march. */
export function marchCloud(origin: Vec3, ray: Vec3, sun: Vec3, displacement: Vec2,
  cover: Float, dim: Vec3, lit: Vec3): Vec4 {
  return Fn(() => {
    const rise = ray.y.max(0.001).toVar();
    const start = float(CLOUD_LAYER.base).sub(origin.y).div(rise).clamp(0, CLOUD_LAYER.reach).toVar();
    const end = float(CLOUD_LAYER.top).sub(origin.y).div(rise).clamp(0, CLOUD_LAYER.reach).toVar();
    const ds = end.sub(start).max(0).div(CLOUD_LAYER.steps).toVar();
    const remaining = float(1).toVar(), colour = vec3(0).toVar();
    const phase = forwardScatter(ray.dot(sun), 0.55).toVar();
    // Fixed midpoint samples, deterministic between frames and camera captures.
    for (let i = 0; i < CLOUD_LAYER.steps; i++) {
      const at = origin.add(ray.mul(start.add(ds.mul(i + 0.5)))).toVar();
      const density = cloudDensity(at as Vec3, displacement, cover).toVar();
      const towardLight = cloudDensity(at.add(sun.mul(220)) as Vec3, displacement, cover);
      const direct = exp(towardLight.mul(-1.6)).mul(phase.mul(0.35).add(0.65)).toVar();
      const opacity = cloudSegment(density, ds as Float).toVar();
      colour.addAssign(mix(dim, lit, direct).mul(remaining.mul(opacity)));
      remaining.mulAssign(opacity.oneMinus());
    }
    const edge = smoothstep(0.005, 0.06, ray.y);
    return vec4(colour.mul(edge), remaining.oneMinus().mul(edge));
  })() as Vec4;
}

/** Default wind of the DEV candidate; callers can instead supply a shared displacement. */
export const cloudWind = (seconds: Float): Vec2 => vec2(seconds.mul(8), seconds.mul(3));
