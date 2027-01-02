/** Visual-only pickup weathering profiles; radius is normalized by tyre radius.
 * No wheel motion, physics or collision parameters live here.
 */
export interface WheelSnow { readonly start: number; readonly full: number; readonly amount: number }
const BODY: Readonly<Record<string, number>> = { trim: 0.7, steel: 0.45 };
const WHEEL: Readonly<Record<string, WheelSnow>> = {
  tyre: { start: 0.77, full: 0.94, amount: 0.62 },
  rim: { start: 0.48, full: 0.57, amount: 0.16 },
  steel: { start: 0.48, full: 0.57, amount: 0.12 },
  metal: { start: 0.77, full: 0.94, amount: 0.22 },
};
export const bodySnow = (material: string): number => Object.hasOwn(BODY, material) ? BODY[material]! : 0;
export const wheelSnow = (material: string): WheelSnow | undefined => Object.hasOwn(WHEEL, material) ? WHEEL[material] : undefined;

/** Dielectric colour coat beneath a polished transparent finish. Values are
 * artistic starting points, not measured automotive material parameters.
 */
export const PAINT_FINISH = {
  baseRoughness: 0.29, clearcoat: 0.9, clearcoatRoughness: 0.10,
  contaminatedRoughness: 0.55,
} as const;

/** Accumulation envelope in body-local space. Grain only modulates an existing
 * deposit: a zero envelope must always leave the original paint exposed.
 */
export const BODY_SNOW_MASK = {
  sill: 0.32, rear: 0.15, settled: 0.12, fresh: 0.35, fullCoverage: 0.40,
} as const;
