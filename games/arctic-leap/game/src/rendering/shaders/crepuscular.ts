import type { Node } from 'three/webgpu';
import { float, Fn, If, smoothstep, vec2 } from 'three/tsl';
import { valueNoise2D } from '../../../../../../arctic-engine/tsl/value-noise.ts';

type Float = Node<'float'>;
type Vec3 = Node<'vec3'>;

/** Provisional linear-radiance gain; moonlight is deliberately restrained.
 * The existing aureole, direct disc and exposure remain authoritative. */
export function shaftGain(profile: string, detail: number): number {
  if (!Number.isFinite(detail) || detail < 5) return 0;
  if (profile === 'golden-hour') return 0.075;
  if (profile === 'aurora' && detail >= 6) return 0.018;
  return 0;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Reference for the directional scattering envelope. Gap contrast, view
 * transmission and strength are unitless; no scattering behind the horizon
 * or on the direct disc. */
export function shaftFactor(mu: number, elevation: number, gap: number, transmission: number, strength: number): number {
  return smooth(0.82, 0.96, mu) * (1 - smooth(0.995, 0.9995, mu))
    * smooth(0.005, 0.05, elevation) * clamp(gap) * clamp(transmission) * clamp(strength);
}

export function shaftFactorNode(mu: Float, elevation: Float, gap: Float, transmission: Float, strength: Float) {
  return smoothstep(0.82, 0.96, mu).mul(smoothstep(0.995, 0.9995, mu).oneMinus())
    .mul(smoothstep(0.005, 0.05, elevation)).mul(gap.clamp(0, 1))
    .mul(transmission.clamp(0, 1)).mul(strength.clamp(0, 1));
}

/** Sky-space crepuscular approximation. Project two directions on a fixed
 * angular ring around the source into the existing middle-cloud coordinate
 * field. The transverse direction fixes the gap pattern in world direction:
 * points along the same radial spoke see the same broad cloud-gap estimate.
 * This is not a shadow-map or scene-depth volumetric integration. */
export function crepuscularFactorNode(direction: Vec3, source: Vec3, transmission: Float, strength: Float) {
  return Fn(() => {
    const mu = direction.dot(source).clamp(-1, 1).toVar();
    const result = float(0).toVar();
    If(mu.greaterThan(0.82).and(mu.lessThan(0.9995)).and(direction.y.greaterThan(0.005)), () => {
      // The branch excludes the singular source direction; clamp protects
      // the normalization even under finite-precision compiler evaluation.
      const tangent = direction.sub(source.mul(mu))
        .div(mu.mul(mu).oneMinus().max(0.0001).sqrt()).toVar();
      let gap: Float = float(0);
      for (const radius of [0.10, 0.18]) {
        const ray = source.mul(Math.sqrt(1 - radius * radius)).add(tangent.mul(radius)).toVar();
        const projected = ray.xz.div(ray.y.max(0).add(0.24));
        const p = vec2(projected.x.mul(1.7).add(projected.y.mul(0.42)),
          projected.y.mul(2.5).sub(projected.x.mul(0.28))).add(vec2(13.7, 7.1)).toVar();
        const finer = vec2(p.x.mul(1.73).sub(p.y.mul(1.05)), p.x.mul(1.05).add(p.y.mul(1.73))).add(7.3);
        const density = valueNoise2D(p).mul(2 / 3).add(valueNoise2D(finer).mul(1 / 3));
        gap = gap.add(smoothstep(0.32, 0.68, density).oneMinus().mul(0.5));
      }
      result.assign(shaftFactorNode(mu, direction.y, smoothstep(0.25, 0.75, gap),
        transmission, strength));
    });
    return result;
  })();
}
