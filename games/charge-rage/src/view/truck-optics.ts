/** Visual-only optical response of the registered pickup.
 * Coordinates are metres in the body mesh, matching vehicle.py's existing
 * front lamp brackets. The projector bulbs are recessed behind these strips.
 * No beam, simulation or collision parameters are changed.
 */
export const DRL_REGION = {
  x: [0.64, 0.66],
  yLow: [0.91, 0.93],
  yHigh: [1.18, 1.20],
  z: [2.46, 2.47],
} as const;

export function lampOutput(lights: number) {
  const darkness = Number.isFinite(lights) ? Math.min(1, Math.max(0, lights)) : 0;
  return { projector: 0.12 + darkness * 2.78, drl: 0.85 + darkness * 0.30 };
}
