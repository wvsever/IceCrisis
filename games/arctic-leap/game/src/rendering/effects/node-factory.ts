import { vec2 } from 'three/tsl';
import { SWELL_COMPONENTS, SWELL_FADE } from '../water-surface';
import { airNodeMaterial } from './air-node';
import { foamNodeMaterial, type FoamSurfaceNode } from './foam-node';
import type { EffectMaterialFactory } from './material-factory';
import { printNodeMaterial } from './print-node';
import { snowfallNodeMaterial } from './snowfall-node';
import type { ComputeSnowfall } from './snowfall-compute';
import type { ComputeBursts } from './burst-compute';
import type { Spindrift } from './spindrift-compute';
import { spindriftNodeMaterial } from './spindrift-node';

/** Same spectrum and radial fade as GPU-04's displaced ocean mesh.
 *  Fine normal-only ripples do not displace particles or the support surface.
 */
export const effectsWaterSurface: FoamSurfaceNode = (point, time, origin) => {
  const waves = SWELL_COMPONENTS.map(({ kx, kz, omega, amplitude }) =>
    point.dot(vec2(kx, kz)).sub(time.mul(omega)).sin().mul(amplitude));
  return waves.reduce((sum, wave) => sum.add(wave))
    .mul(point.sub(origin).length().mul(-SWELL_FADE).exp());
};

/** Opt in only from a qualified node renderer. Never infer support from navigator.gpu. */
export function createNodeEffectMaterials(surface: FoamSurfaceNode = effectsWaterSurface, computed?: ComputeSnowfall, bursts?: ComputeBursts, drift?: Spindrift): EffectMaterialFactory {
  const factory: EffectMaterialFactory = (kind, uniforms, floes, light, capacity) => {
    switch (kind) {
      case 'prints': return printNodeMaterial(uniforms, floes, light);
      case 'foam': return foamNodeMaterial(uniforms, surface, light);
      case 'air': return airNodeMaterial(uniforms, surface, light);
      case 'snowfall': {
        if (computed && capacity !== computed.capacity) throw new RangeError('Native snowfall capacity mismatch');
        return snowfallNodeMaterial(uniforms, light, computed);
      }
    }
  };
  if (bursts) factory.burst = (uniforms, light) => ({ ...airNodeMaterial(uniforms, surface, light, bursts), workload: bursts });
  if (drift) factory.spindrift = (uniforms, light) => spindriftNodeMaterial(uniforms, light, drift);
  return factory;
}
