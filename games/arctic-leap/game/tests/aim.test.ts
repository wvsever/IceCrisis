import { expect, test } from 'vitest';
import { missOf } from '../src/feedback/aim';
import { createGame, predictJump } from '../src/simulation/simulation';
import { makeCourse, makeFloe, standAt } from './helpers';

const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7)]);
const jump = (charge: number, yaw: number) => {
  const state = createGame(course);
  standAt(course, state, 0, { x: 0, z: 2 });
  return predictJump(course, 0, course.floes[0]!, state.bear.position, charge, yaw, Math.PI / 4);
};
const says = (charge: number, yaw = 0) => missOf(course, 0, 0, jump(charge, yaw));

test('a safe landing needs no advice', () => { expect(jump(0.65, 0).verdict).toBe('safe'); expect(says(0.65)).toBeNull(); });
test('short and far jumps say so', () => { expect(says(0.1)).toBe('short'); expect(says(1)).toBe('far'); });
// Yaw grows towards +X, which is to the left of a player looking along +Z.
test('jumps beside the floe name the side', () => { expect(says(0.7, 0.9)).toBe('left'); expect(says(0.7, -0.9)).toBe('right'); });
test('flying over the next floe is too far, even when the one after it is closer', () => {
  const longer = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 6.6), makeFloe(2, 0, 13.6)]), state = createGame(longer);
  standAt(longer, state, 0, { x: 0, z: 2 });
  const over = predictJump(longer, 0, longer.floes[0]!, state.bear.position, 1, 0, Math.PI / 4);
  expect(over.verdict).not.toBe('safe');
  expect(missOf(longer, 0, 0, over)).toBe('far');
});
