import { describe, expect, test } from 'vitest';
import { better, CHECKED_SEEDS, COLDEST, coldOf, crossingCourse, FIRST, onwards, readBest } from '../src/session/journey';
import { RECOVERY, TICK_RATE } from '../src/simulation/constants';
import { createGame, idleControls, stepGame } from '../src/simulation/simulation';
import { courseProblem, generateCourse, LAUNCH_SEED } from '../src/world/generate';
import { makeCourse, makeFloe } from './helpers';

describe('a journey', () => {
  test('starts with the course of a launch, and only uses courses that are checked in full', () => {
    expect(crossingCourse(1)).toEqual({ seed: LAUNCH_SEED, course: 'varied-v3' });
    const seeds = Array.from({ length: 120 }, (_, n) => crossingCourse(n + 2).seed);
    expect(Math.min(...seeds)).toBe(1); expect(Math.max(...seeds)).toBe(CHECKED_SEEDS);
    expect(seeds.every((s, n) => s !== seeds[n + 1])).toBe(true);
    const { seed, course } = crossingCourse(2), second = generateCourse(seed, 10, course);
    expect(courseProblem(second)).toBeNull(); expect(second).not.toEqual(generateCourse(LAUNCH_SEED));
  }, 60_000);

  test('takes points and the streak along', () => {
    const second = onwards(FIRST, { points: 130, streak: 2 });
    expect(second).toEqual({ crossing: 2, points: 130, streak: 2 });
    expect(onwards(second, { points: 70, streak: 0 })).toEqual({ crossing: 3, points: 200, streak: 0 });
    expect(createGame(generateCourse(2), { streak: 2 }).score).toMatchObject({ streak: 2, fish: 0, points: 0 });
  });

  test('the water gets colder, up to a limit, and a single course stays as it was', () => {
    expect([1, 2, 4].map(coldOf)).toEqual([1, 1.1, 1.3]); expect(coldOf(99)).toBe(COLDEST);
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]), lasts = (cold?: number) => {
      const state = createGame(course, cold === undefined ? {} : { cold });
      state.bear.mode = 'swim'; state.bear.floe = -1; state.bear.position = { x: 0, y: -0.47, z: 30 };
      while (!state.outcome) stepGame(course, state, idleControls());
      return state.tick / TICK_RATE;
    };
    expect(lasts()).toBeCloseTo(RECOVERY.energy, 1); expect(lasts(COLDEST)).toBeCloseTo(RECOVERY.energy / COLDEST, 1);
    expect('cold' in createGame(course)).toBe(false);
  });

  test('remembers the best of points and crossings, and survives nonsense', () => {
    expect(better(null, { points: 90, crossings: 1 })).toEqual({ points: 90, crossings: 1 });
    expect(better({ points: 200, crossings: 1 }, { points: 90, crossings: 3 })).toEqual({ points: 200, crossings: 3 });
    for (const text of [null, '', '{', '3', '{"points":-1,"crossings":1}', '{"points":"9","crossings":1}']) expect(readBest(text)).toBeNull();
    expect(readBest(JSON.stringify({ points: 5, crossings: 2 }))).toEqual({ points: 5, crossings: 2 });
  });
});
