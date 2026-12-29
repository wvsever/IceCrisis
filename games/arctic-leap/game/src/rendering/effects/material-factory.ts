import type { Material, Vector4 } from 'three';
import type { LightProfile } from '../light';
import { airMaterial, foamMaterial, printMaterial, snowfallMaterial, type EffectUniforms } from './materials';

import { snowfallGust } from './snowfall-wind';

export type EffectPassName = 'prints' | 'foam' | 'air' | 'snowfall';

export interface EffectMaterialPass {
  material: Material;
  /** Called immediately before a visible pass draws, after drawing-buffer size is known. */
  sync?: () => void;
}

/** One renderer-specific material set for the same event producers and buffers. */
export type EffectMaterialFactory = (kind: EffectPassName, uniforms: EffectUniforms,
  floes: readonly Vector4[], light: LightProfile) => EffectMaterialPass;

export const legacyEffectMaterials: EffectMaterialFactory = (kind, uniforms, floes, light) => {
  switch (kind) {
    case 'prints': return { material: printMaterial(uniforms, [...floes], light) };
    case 'foam': return { material: foamMaterial(uniforms, light) };
    case 'air': return { material: airMaterial(uniforms, light) };
    case 'snowfall': {
      const material = snowfallMaterial(uniforms, light);
      return { material, sync: () => snowfallGust(uniforms.uTime.value, material.uniforms.uSnowGust!.value) };
    }
  }
};
