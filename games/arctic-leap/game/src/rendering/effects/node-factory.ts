import { vec2 } from 'three/tsl';
import { SWELL_COMPONENTS, SWELL_FADE } from '../water-surface';
import { airNodeMaterial } from './air-node';
import { foamNodeMaterial, type FoamSurfaceNode } from './foam-node';
import type { EffectMaterialFactory } from './material-factory';
import { printNodeMaterial } from './print-node';
import { flakeNodeMaterial } from './flake-node';
import { snowfallNodeMaterial } from './snowfall-node';
import { createComputeSnowfall, type ComputeSnowfall } from './snowfall-compute';
import { createComputeBursts, type ComputeBursts } from './burst-compute';
import type { NativeCompute } from '../../../../../../arctic-engine/gpu/compute/native-compute.ts';
import type { ReliefPrints } from '../../../../../../arctic-engine/ice/relief-prints.ts';
import { burstNodeMaterial } from './burst-node';
import { BURSTS, flakesIn } from './burst-kinds';
import type { LightProfile } from '../light';
import type { QualityName } from '../quality';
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
        return computed ? flakeNodeMaterial(uniforms, light, computed) : snowfallNodeMaterial(uniforms, light);
      }
    }
  };
  if (bursts) factory.burst = (uniforms, light) => burstNodeMaterial(uniforms, surface, light, bursts);
  if (drift) factory.spindrift = (uniforms, light) => spindriftNodeMaterial(uniforms, light, drift);
  return factory;
}

/** The effects of the playable game: snowfall and bursts of snow and water are moved by the graphics card.
 * `tracks` presses the paw prints into the snow itself. */
export function createGameEffects(compute: NativeCompute | undefined, quality: QualityName, light: LightProfile, tracks?: ReliefPrints): EffectMaterialFactory {
  if (!compute) return createNodeEffectMaterials();
  const amounts = BURSTS[quality], flakes = flakesIn(quality, light.name), bursts = createComputeBursts(compute, amounts.capacity);
  const factory = createNodeEffectMaterials(effectsWaterSurface, createComputeSnowfall(compute, flakes), bursts), { burst } = factory;
  factory.burst = (...given) => ({ ...burst!(...given), amounts });
  return Object.assign(factory, { flakes, tracks });
}
