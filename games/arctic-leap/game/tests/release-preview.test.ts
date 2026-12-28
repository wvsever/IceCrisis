import { expect, test } from 'vitest';
import { releasePreview } from '../src/feedback/release-preview';
import { createGame, idleControls, previewJump, stepGame, type BearMode } from '../src/simulation/simulation';
import { generateCourse } from '../src/world/generate';

test('release preview matches authoritative launches and their original prediction', () => {
  const course = generateCourse(20261227);
  for (const mode of ['ice', 'air', 'swim', 'climb'] as BearMode[]) {
    for (const charge of [-1, 0, 0.5, 1]) {
      for (const held of [false, true]) {
        for (const cancel of [false, true]) {
          const state = createGame(course);
          state.bear.mode = mode;
          state.bear.charge = charge;
          // Non-ice states cannot be valid charging states; the guard must still reject them.
          const controls = { ...idleControls(), charge: held, cancel, aimYaw: 0.13 };
          const before = structuredClone(state);
          const prediction = releasePreview(course, state, controls);
          expect(state).toEqual(before);
          if (mode !== 'ice') {
            expect(prediction).toBeNull();
            continue;
          }
          const original = previewJump(course, state, controls.aimYaw, controls.aimPitch);
          stepGame(course, state, controls);
          const launched = state.events.some(event => event.type === 'launch');
          expect(prediction !== null).toBe(launched);
          expect(prediction).toEqual(launched ? original : null);
        }
      }
    }
  }
  const ended = createGame(course);
  ended.bear.charge = 1;
  ended.outcome = 'arrived';
  expect(releasePreview(course, ended, idleControls())).toBeNull();
});
