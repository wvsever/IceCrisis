import { expect, test } from 'vitest';
import { gameplayGuidance } from '../src/feedback/guidance';
import { BEAR, RECOVERY } from '../src/simulation/constants';
import { catchable } from '../src/simulation/course';
import { climbTarget, createGame, predictJump, type JumpPrediction } from '../src/simulation/simulation';
import { makeCourse, makeFloe, standAt } from './helpers';

const fish = (id: number, gap: number) => ({ id, gap, center: { x: 0, z: 3 }, heading: 0, span: 2, period: 5, offset: 0 });
const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7)], [fish(0, 0), fish(1, 0)]);
const guidance = (state: ReturnType<typeof createGame>, preview: JumpPrediction | null = null, furthest = 0, notice = '') =>
  gameplayGuidance(course, state, preview, furthest, catchable(course), notice);

test('predicted landing remains distinct from confirmed results and survives an input notice', () => {
  const state = createGame(course);
  standAt(course, state, 0, { x: 0, z: 2 });
  state.bear.charge = 0.65;
  const safe = predictJump(course, 0, course.floes[0]!, state.bear.position, 0.65, 0, Math.PI / 4);
  const water = predictJump(course, 0, course.floes[0]!, state.bear.position, 0.1, 0, Math.PI / 4);
  expect(safe.verdict).toBe('safe');
  expect(guidance(state, safe, 0, 'drag to aim')).toBe('Predicted safe landing · Release Space to jump · drag to aim');
  expect(water.verdict).toBe('water');
  expect(guidance(state, water)).toBe('Predicted water landing: too short');
  const uncertain = { ...safe, verdict: 'uncertain' as const, inset: 0 };
  expect(guidance(state, uncertain)).toBe('Uncertain landing · Near the ice edge');
  state.bear.charge = -1;
  expect(guidance(state, safe)).not.toContain('Release Space');
});

test('swim and climb prompts track reach, and never claim the bear is already on ice', () => {
  const state = createGame(course);
  Object.assign(state.bear, { mode: 'swim', floe: -1, position: { x: 100, y: BEAR.swimHeight, z: 100 } });
  expect(climbTarget(course, state)).toBe(-1);
  expect(guidance(state, null, 0, 'drag to aim')).toBe('Swim towards the ice · drag to aim');
  state.bear.position = { x: 0, y: BEAR.swimHeight, z: 0 };
  expect(climbTarget(course, state)).toBe(0);
  expect(guidance(state)).toBe('Ice within reach · Press E to climb out');
  state.bear.mode = 'climb';
  state.bear.floe = 0;
  state.bear.climb.time = RECOVERY.climbTime / 2;
  expect(guidance(state)).toBe('Climbing onto the ice');
  state.bear.mode = 'ice';
  expect(guidance(state, null, 1)).toBe('');
});

test('airborne prompts respect catch timing, one catch per gap and terminal outcomes', () => {
  const state = createGame(course);
  state.bear.mode = 'air';
  expect(course.fish.length).toBe(2);
  expect(catchable(course)).toBe(1);
  expect(guidance(state)).toBe('Click to attempt a fish catch');
  state.bear.catchTime = 0.1;
  state.bear.catchCooldown = 0.5;
  expect(guidance(state)).toBe('Catch attempt active');
  state.bear.catchTime = 0;
  expect(guidance(state)).toBe('Catch recovering');
  state.bear.catchCooldown = 0;
  state.score.fish = 1;
  expect(guidance(state)).toBe('');
  state.outcome = 'exhausted';
  expect(guidance(state, null, 0, 'drag to aim')).toBe('');
});

test('guidance does not mutate simulation or course', () => {
  const state = createGame(course);
  const before = structuredClone({ course, state });
  guidance(state);
  expect({ course, state }).toEqual(before);
});
