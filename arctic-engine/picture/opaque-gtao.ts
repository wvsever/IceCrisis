/** Native WebGPU depth/normal GTAO graph, extracted from the AR-08 review fixture. */
import type { Camera, Scene } from 'three';
import { builtinAOContext, float, mix, mrt, normalView, pass, screenUV, uniform } from 'three/tsl';
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js';

export interface OpaqueGtaoSettings {
  /** View-space metres, strictly positive. */
  readonly radius: number;
  readonly thickness: number;
  readonly samples: number;
  /** Initial blend, zero is the neutral lighting context. */
  readonly strength: number;
}

export function validateOpaqueGtao(settings: OpaqueGtaoSettings): void {
  if (!Number.isFinite(settings.radius) || settings.radius <= 0 ||
      !Number.isFinite(settings.thickness) || settings.thickness <= 0 || settings.thickness > settings.radius ||
      !Number.isInteger(settings.samples) || settings.samples < 1 || settings.samples > 64 ||
      !Number.isFinite(settings.strength) || settings.strength < 0 || settings.strength > 1)
    throw new RangeError('Invalid opaque GTAO settings');
}

/**
 * Per-scene, per-camera graph. Both passes exclude transparent draws. The
 * caller owns presentation and must composite transparent objects with the same
 * opaque depth before using this for gameplay. Do not combine with another
 * screen-space contact mask or apply it to final scene RGB.
 * Only use on observed native WebGPU. No global context or borrowed resource disposal.
 */
export function opaqueGtao(scene: Scene, camera: Camera, settings: OpaqueGtaoSettings) {
  validateOpaqueGtao(settings);
  const pre = pass(scene, camera);
  pre.transparent = false;
  pre.setMRT(mrt({ output: normalView }));
  const effect = ao(pre.getTextureNode('depth'), pre.getTextureNode(), camera);
  effect.radius.value = settings.radius;
  effect.thickness.value = settings.thickness;
  effect.samples.value = settings.samples;
  effect.resolutionScale = 1;
  effect.useTemporalFiltering = false;
  const amount = uniform(settings.strength);
  const visibility = effect.getTextureNode().sample(screenUV).r;
  const lit = pass(scene, camera);
  lit.transparent = false;
  lit.contextNode = builtinAOContext(mix(float(1), visibility.clamp(0, 1), amount.clamp(0, 1)));
  let closed = false;
  return {
    /** Borrowed nodes; dispose consuming pipelines first. */
    pre, lit, visibility, amount,
    dispose() {
      if (closed) return;
      closed = true;
      lit.dispose();
      effect.dispose();
      pre.dispose();
    },
  };
}
