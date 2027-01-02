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
