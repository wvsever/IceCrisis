import { FISH, GRAVITY } from '../simulation/constants';
import { fishPose, type Fish } from '../simulation/course';
import { clamp, type Vec3 } from '../simulation/math';

/** Cosmetic only: surface crossings of the existing ballistic centre trajectory. */
const launchSpeed = GRAVITY * FISH.leapTime / 2;
const root = Math.sqrt(launchSpeed * launchSpeed + 2 * GRAVITY * FISH.startDepth);
export const emergence = (-2 * FISH.startDepth) / (launchSpeed + root);
export const reentry = (launchSpeed + root) / GRAVITY;
export const REENTRY_RIPPLE_TIME = 0.55;

export interface FishRipple {
  at: Vec3;
  radius: number;
  opacity: number;
  anticipation: boolean;
}

/** One bounded ring per fish, anchored to the actual surface crossing, never to the swimming model. */
export function fishRipple(fish: Fish, time: number, cue: number): FishRipple | null {
  const elapsed = fishPose(fish, time).elapsed;
  let crossing: number, radius: number, opacity: number, anticipation: boolean;
  if (cue > 0 || elapsed < emergence) {
    anticipation = true;
    crossing = emergence;
    const progress = clamp(cue, 0, 1);
    radius = 1 - 0.72 * (elapsed < emergence ? 1 : progress);
    opacity = elapsed < emergence
      ? 0.95 * (1 - elapsed / emergence)
      : (0.45 + 0.5 * progress) * clamp(progress * 8, 0, 1);
  } else if (elapsed >= reentry && elapsed < reentry + REENTRY_RIPPLE_TIME) {
    anticipation = false;
    crossing = reentry;
    const progress = (elapsed - reentry) / REENTRY_RIPPLE_TIME;
    radius = 0.22 + 0.83 * progress;
    opacity = 0.8 * (1 - progress) ** 2;
  } else return null;
  const displacement = (crossing / FISH.leapTime - 0.5) * fish.span;
  return { at: { x: fish.center.x + Math.sin(fish.heading) * displacement, y: 0.025,
    z: fish.center.z + Math.cos(fish.heading) * displacement }, radius, opacity, anticipation };
}
