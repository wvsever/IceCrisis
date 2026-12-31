import type { Node } from 'three/webgpu';
import { float, Fn, If, smoothstep, vec2 } from 'three/tsl';
import { valueNoise2D } from '../../../../../../arctic-engine/tsl/value-noise.ts';

export const CLOUD_SLAB = Object.freeze({ extinction: 1.7, lower: 0.025, upper: 0.8 });
type Float = Node<'float'>;
type Vec3 = Node<'vec3'>;

/** Replace only the overcast middle layer at qualified detail levels.
 * Ocean's low-frequency analytic reflection, neutral inspection and night
 * retain the existing inexpensive paths. */
export function cloudSlabSteps(profile: string, detail: number): number {
  return profile === 'overcast' && Number.isFinite(detail) && detail >= 5
    ? detail >= 6 ? 4 : 3 : 0;
}

/** Fixed midpoint quadrature of a soft vertical density envelope. */
export function cloudSlabSamples(steps: number) {
  if (steps !== 3 && steps !== 4) throw Error('Unsupported cloud slab sample count');
  return Array.from({ length: steps }, (_, i) => {
    const height = (i + 0.5) / steps;
    return { height, weight: 4 * height * (1 - height) };
  });
}

/** CPU optical reference for a bounded effective slab thickness.
 * Authored dimensionless geometry, not calibrated cloud-water content. */
export function cloudSlabOpacity(coverage: number, elevation: number, envelope: number, strength: number): number {
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const slant = Math.min(1.35, Math.max(0.8, 0.4 / Math.max(0.18, elevation)));
  return -Math.expm1(-CLOUD_SLAB.extinction * clamp(coverage) * clamp(envelope) * clamp(strength) * slant);
}

/** Shared optical law: extinction integrates along the view ray; the caller
 * supplies the smooth angular envelope. No extra light-ray march. */
export function cloudSlabOpacityNode(coverage: Float, elevation: Float, envelope: Float, strength: Float) {
  const slant = float(0.4).div(elevation.max(0.18)).clamp(0.8, 1.35);
  return coverage.clamp(0, 1).mul(envelope.clamp(0, 1)).mul(strength.clamp(0, 1))
    .mul(slant).mul(-CLOUD_SLAB.extinction).exp().oneMinus();
}

/** The turned and scaled lookup of the next finer octave, as in the projected middle layer. */
const finer = (p: Node<'vec2'>) =>
  vec2(p.x.mul(1.73).sub(p.y.mul(1.05)), p.x.mul(1.05).add(p.y.mul(1.73))).add(7.3);

/** A small, direction-anchored volumetric approximation. The two broad octaves
 * are integrated through a finite sheared slab along the ray; midpoint weights
 * are normalized, so the sample count does not rescale the density. The finer
 * octaves of the projected layer are read once, at mid-height: averaged over
 * the slab they cancel out and the overcast sky loses its cloud structure.
 * For the same reason the edge is applied to the integrated density, not to
 * each sample. No screen-space jitter, time, textures, or extra render pass. */
export function cloudSlabCoverageNode(direction: Vec3, elevation: Float, steps: number) {
  const samples = cloudSlabSamples(steps);
  const total = samples.reduce((sum, sample) => sum + sample.weight, 0);
  return Fn(() => {
    const coverage = float(0).toVar();
    If(elevation.greaterThan(CLOUD_SLAB.lower).and(elevation.lessThan(CLOUD_SLAB.upper)), () => {
      const projected = direction.xz.div(elevation.add(0.24));
      const base = vec2(projected.x.mul(1.7).add(projected.y.mul(0.42)),
        projected.y.mul(2.5).sub(projected.x.mul(0.28))).add(vec2(13.7, 7.1)).toVar();
      const density = float(0).toVar();
      for (const { height, weight } of samples) {
        const p = base.add(projected.mul((height - 0.5) * 0.5)).add(vec2((height - 0.5) * 0.3, (0.5 - height) * 0.2)).toVar();
        density.addAssign(valueNoise2D(p).mul(0.5).add(valueNoise2D(finer(p)).mul(0.25)).mul(weight / total));
      }
      const third = finer(finer(base)).toVar();
      let weight = 0.875;
      density.addAssign(valueNoise2D(third).mul(0.125));
      if (steps === 4) {
        density.addAssign(valueNoise2D(finer(third)).mul(0.0625));
        weight += 0.0625;
      }
      coverage.assign(smoothstep(0.32, 0.68, density.div(weight)));
    });
    return coverage;
  })();
}
