import { observedBackend } from '../../../../../../arctic-engine/gpu/capabilities.ts';

/** Available per-stage sampled-texture and sampler bindings after reserving
 * renderer, shadow and environment bindings. Counts are not texture memory.
 */
export interface MaterialBindingBudget {
  sampledTextures: number;
  samplers: number;
}

export type MaterialBindingDecision =
  | { status: 'within-budget'; sampledTextures: number; samplers: number }
  | { status: 'unsupported' | 'rejected'; reason: string };

const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;

/**
 * Conservative admission for explicit material-owned fragment sampling.
 * Each declared texture slot counts separately even when texture identities
 * alias; actual compiler deduplication is not assumed. Caller must reserve
 * all other bindings and obtain limits from the actual initialized backend.
 * This is not a pipeline compilation, memory or performance measurement.
 */
export function checkMaterialBindings(backend: unknown, limits: MaterialBindingBudget | undefined,
  reserved: MaterialBindingBudget, material: MaterialBindingBudget): MaterialBindingDecision {
  if (observedBackend(backend) === 'unknown' || !limits) {
    return { status: 'unsupported', reason: 'Actual backend or binding limits unavailable' };
  }
  const numbers = [limits.sampledTextures, limits.samplers, reserved.sampledTextures, reserved.samplers,
    material.sampledTextures, material.samplers];
  if (!numbers.every(valid)) return { status: 'rejected', reason: 'Invalid binding counts' };
  if (reserved.sampledTextures > limits.sampledTextures || reserved.samplers > limits.samplers ||
      material.sampledTextures > limits.sampledTextures - reserved.sampledTextures ||
      material.samplers > limits.samplers - reserved.samplers) {
    return { status: 'rejected', reason: 'Material exceeds remaining per-stage binding budget' };
  }
  return { status: 'within-budget', sampledTextures: material.sampledTextures, samplers: material.samplers };
}
