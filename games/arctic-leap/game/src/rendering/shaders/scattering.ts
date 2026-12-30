import type { Node } from 'three/webgpu';
import { float } from 'three/tsl';
import { SCATTERING, PHASE_LAW, forwardPhaseParameters } from '../atmospheric-scattering';

/** Peak-normalized forward phase. mu is already clamped to [-1,1].
 * g is an authored constant in [0,1); coefficient preparation is CPU-side. */
export function forwardPhaseNode(mu: Node<'float'>, g: number) {
  const { peak, angularScale } = forwardPhaseParameters(g);
  return float(peak).div(mu.oneMinus().mul(angularScale).add(peak)).pow(PHASE_LAW.forwardExponent);
}

/** Shared TSL counterpart to the CPU and legacy GLSL clear-air response.
 * Preserve arithmetic grouping and the authored single-scattering proxy.
 * The caller supplies elevation and source/view cosine, not scene radiance.
 */
export function atmosphericResponseNode(elevation: Node<'float'>, cosine: Node<'float'>) {
  const c = SCATTERING, mu = cosine.clamp(-1, 1);
  const molecular = mu.mul(mu).add(1).mul(PHASE_LAW.rayleighNormalization * c.rayleighStrength).add(c.rayleighBase);
  const aerosol = forwardPhaseNode(mu, c.broadG).mul(c.broadStrength).mul(elevation.max(0).mul(-c.horizonFalloff).exp())
    .add(forwardPhaseNode(mu, c.forwardG).mul(c.forwardStrength));
  return { molecular, aerosol };
}
