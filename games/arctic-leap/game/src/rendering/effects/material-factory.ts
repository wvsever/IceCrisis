import type { Material, Vector4 } from 'three';
import type { LightProfile } from '../light';
import type { EffectUniforms } from './materials';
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

/** The materials for the event producers and their buffers. */
export interface EffectMaterialFactory {
  (kind: EffectPassName, uniforms: EffectUniforms, floes: readonly Vector4[], light: LightProfile, capacity?: number): EffectMaterialPass;
  burst?: (uniforms: EffectUniforms, light: LightProfile) => EffectMaterialPass & { workload: ComputeBursts; amounts?: BurstAmounts };
  /** Flakes in the air, if not as many as the quality level says. */
  flakes?: number;
  /** Takes over the paw prints: they are pressed into the snow itself, and the pass `prints` stays empty. */
  tracks?: Pick<ReliefPrints, 'add' | 'reset'>;
  spindrift?: (uniforms: EffectUniforms, light: LightProfile) => EffectMaterialPass & { workload: Spindrift };
}
