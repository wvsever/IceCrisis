import type { Material, Vector4 } from 'three';
import type { LightProfile } from '../light';
import { airMaterial, foamMaterial, printMaterial, snowfallMaterial, type EffectUniforms } from './materials';

import { snowfallGust } from './snowfall-wind';
import type { ComputeBursts } from './burst-compute';
import type { ReliefPrints } from '../../../../../../arctic-engine/ice/relief-prints.ts';
import type { BurstAmounts } from './burst-kinds';
import type { Spindrift } from './spindrift-compute';

export type EffectPassName = 'prints' | 'foam' | 'air' | 'snowfall';

export interface EffectMaterialPass {
  material: Material;
  /** Called immediately before a visible pass draws, after drawing-buffer size is known. */
  sync?: () => void;
  /** Optional native workload, submitted before rendering on the owning device. */
  prepare?: (gameTime: number) => void;
  /** Releases what the pass owns besides its material and geometry. */
  dispose?: () => void;
}

/** One renderer-specific material set for the same event producers and buffers. */
export interface EffectMaterialFactory {
  (kind: EffectPassName, uniforms: EffectUniforms, floes: readonly Vector4[], light: LightProfile, capacity?: number): EffectMaterialPass;
  burst?: (uniforms: EffectUniforms, light: LightProfile) => EffectMaterialPass & { workload: ComputeBursts; amounts?: BurstAmounts };
  /** Flakes in the air, if not as many as the quality level says. */
  flakes?: number;
  /** Takes over the paw prints: they are pressed into the snow itself, and the pass `prints` stays empty. */
  tracks?: Pick<ReliefPrints, 'add' | 'reset'>;
  spindrift?: (uniforms: EffectUniforms, light: LightProfile) => EffectMaterialPass & { workload: Spindrift };
}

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
