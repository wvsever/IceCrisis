import type { Node } from 'three/webgpu';
import { float } from 'three/tsl';

/** Artist-authored shallow marine aerosol layer in world metres.
 * Beer–Lambert-inspired opacity, not measured Arctic meteorology.
 * The cap protects nearby gameplay cues and limits mismatch with the water horizon. */
export const SEA_MIST = Object.freeze({ scaleHeight: 5, extinctionLength: 100, maxOpacity: 0.22, smallDelta: 0.01 });

/** Mean exponential density along a segment between nonnegative endpoint heights.
 * Clamping endpoints models the layer above sea level; this is not underwater optics.
 * The horizontal limit is evaluated at the midpoint to avoid cancellation. */
export function seaMistOpacity(distance: number, cameraHeight: number, surfaceHeight: number): number {
  const { scaleHeight, extinctionLength, maxOpacity, smallDelta } = SEA_MIST;
  const a = Math.max(0, cameraHeight) / scaleHeight;
  const b = Math.max(0, surfaceHeight) / scaleHeight;
  const delta = Math.abs(a - b);
  const mean = delta < smallDelta ? Math.exp(-(a + b) * 0.5)
    : Math.exp(-Math.min(a, b)) * (-Math.expm1(-delta) / delta);
  return maxOpacity * -Math.expm1(-Math.max(distance, 0) * mean / extinctionLength);
}

/** Closed-form path integration: no ray march, random jitter, history buffer,
 * texture, compute dispatch, or additional render pass. */
export function seaMistOpacityNode(distance: Node<'float'>, cameraHeight: Node<'float'>, surfaceHeight: Node<'float'>) {
  const { scaleHeight, extinctionLength, maxOpacity, smallDelta } = SEA_MIST;
  const a = cameraHeight.max(0).div(scaleHeight);
  const b = surfaceHeight.max(0).div(scaleHeight);
  const delta = a.sub(b).abs();
  const integral = a.min(b).negate().exp()
    .mul(delta.negate().exp().oneMinus().div(delta.max(smallDelta)));
  const mean = delta.lessThan(smallDelta).select(a.add(b).mul(-0.5).exp(), integral);
  return distance.max(0).mul(mean).div(extinctionLength).negate().exp().oneMinus().mul(maxOpacity);
}

/** Independent transmittances multiply; no additive opacity overshoot. */
export function combineMistNode(base: Node<'float'>, mist: Node<'float'>) {
  return float(1).sub(base.oneMinus().mul(mist.oneMinus()));
}
