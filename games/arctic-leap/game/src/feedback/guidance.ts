import { missOf } from './aim';
import type { Course } from '../simulation/course';
import { climbTarget, type GameState, type JumpPrediction } from '../simulation/simulation';

const MISS = { short: 'too short', far: 'too far', left: 'too far left', right: 'too far right' } as const;

/** Read-only presentation of the current simulation. A prediction is not a confirmed landing,
 * a catch attempt is not a catch, and a climb prompt is only offered within authoritative reach. */
export function gameplayGuidance(
  course: Course, state: GameState, preview: JumpPrediction | null, furthest: number,
  totalFish: number, notice: string,
): string {
  if (state.outcome) return '';
  const { bear } = state;
  let primary = '';
  if (preview && bear.mode === 'ice' && bear.charge >= 0) {
    if (preview.verdict === 'safe') primary = 'Predicted safe landing · Release Space to jump';
    else if (preview.verdict === 'uncertain') primary = 'Uncertain landing · Near the ice edge';
    else {
      const miss = missOf(course, state.tick, bear.floe, preview);
      primary = 'Predicted water landing' + (miss ? `: ${MISS[miss]}` : '');
    }
  } else if (bear.mode === 'swim') {
    primary = climbTarget(course, state) >= 0 ? 'Ice within reach · Press E to climb out' : 'Swim towards the ice';
  } else if (bear.mode === 'climb') {
    primary = 'Climbing onto the ice';
  } else if (bear.mode === 'air' && state.score.fish < totalFish) {
    if (bear.catchTime > 0) primary = 'Catch attempt active';
    else if (bear.catchCooldown > 0) primary = 'Catch recovering';
    else primary = 'Click to attempt a fish catch';
  } else if (bear.mode === 'ice' && furthest === 0) {
    primary = 'Go to the edge, hold Space, release when the predicted landing is safe';
  }
  return primary && notice ? `${primary} · ${notice}` : primary || notice;
}
