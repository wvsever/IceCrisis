import { vec2 } from 'three/tsl';
import { SWELL_COMPONENTS, SWELL_FADE } from '../water-surface';
import { airNodeMaterial } from './air-node';
import { foamNodeMaterial, type FoamSurfaceNode } from './foam-node';
import type { EffectMaterialFactory } from './material-factory';
import { printNodeMaterial } from './print-node';
import { snowfallNodeMaterial } from './snowfall-node';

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
export function createNodeEffectMaterials(surface: FoamSurfaceNode = effectsWaterSurface): EffectMaterialFactory {
  return (kind, uniforms, floes, light) => {
    switch (kind) {
      case 'prints': return printNodeMaterial(uniforms, floes, light);
      case 'foam': return foamNodeMaterial(uniforms, surface, light);
      case 'air': return airNodeMaterial(uniforms, surface, light);
      case 'snowfall': return snowfallNodeMaterial(uniforms, light);
    }
  };
}
