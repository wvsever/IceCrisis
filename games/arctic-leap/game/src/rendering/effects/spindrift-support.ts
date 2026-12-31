import { edgeInfo, FLOE_SHAPES, type FloeModel } from '../../simulation/shapes';

/** Conservative support disk inside the existing convex collision outline.
 * Reserve space for soft sprite edges. Cosmetic flat-top approximation,
 * not a terrain height query or new collision geometry. */
export function spindriftRadius(model: FloeModel): number {
  return Math.max(0, edgeInfo(FLOE_SHAPES[model].outline, 0, 0).inset - 0.3);
}
