import type { Node } from 'three/webgpu';

/** Authored aerial-perspective scale, in metres. Not a calibrated
 * atmospheric extinction coefficient or a physically integrated path. */
export const DAYLIGHT_EXTINCTION = Object.freeze({ distance: 430, exponent: 1.35 } as const);

/** CPU reference for diagnostics. expm1 avoids cancellation near zero.
 * The input is finite positive view-space metres; negative depth clamps to zero. */
export function daylightHazeFactor(distance: number): number {
  return -Math.expm1(-Math.pow(Math.max(distance, 0) / DAYLIGHT_EXTINCTION.distance, DAYLIGHT_EXTINCTION.exponent));
}

/** Shared TSL expression for aerial perspective. Keep the existing authored
 * curve, positive depth convention and linear-space blend factor. The caller
 * supplies the distance and owns colour, fog exclusions and output transforms.
 */
export function daylightHazeNode(distance: Node<'float'>) {
  return distance.max(0).div(DAYLIGHT_EXTINCTION.distance).pow(DAYLIGHT_EXTINCTION.exponent).negate().exp().oneMinus();
}
