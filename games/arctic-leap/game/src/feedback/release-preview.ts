import type { Course } from '../simulation/course';
import { previewJump, type Controls, type GameState } from '../simulation/simulation';

/**
 * Capture the pre-step prediction only for a possible launch. The display
 * prediction is independent and still updated every rendered frame.
 * Keep this predicate aligned with stepIce; tests compare it to actual launch events.
 */
export function releasePreview(course: Course, state: GameState, controls: Controls) {
  if (state.outcome || state.bear.mode !== 'ice' || state.bear.charge < 0 || controls.charge || controls.cancel) return null;
  return previewJump(course, state, controls.aimYaw, controls.aimPitch);
}
