import { describe, expect, test } from 'vitest';
import { better, COLDEST, coldOf, crossingCourse, FASTEST, FIRST, onwards, paceOf, readBest, SEEDS } from '../src/session/journey';
import { RECOVERY, TICK_RATE } from '../src/simulation/constants';
import { floePose } from '../src/simulation/course';
import { createGame, idleControls, stepGame } from '../src/simulation/simulation';
import { courseProblem, generateCourse, LAUNCH_SEED, quicken } from '../src/world/generate';
import { makeCourse, makeFloe } from './helpers';

describe('a journey', () => {
  test('starts with the course of a launch, and only uses courses that are checked in full', () => {
    expect(crossingCourse(1)).toEqual({ seed: LAUNCH_SEED, course: 'varied-v3' });
    const seeds = Array.from({ length: 2 * SEEDS.length }, (_, n) => crossingCourse(n + 2).seed);
    expect(new Set(seeds)).toEqual(new Set(SEEDS)); expect(seeds.every((s, n) => s !== seeds[n + 1])).toBe(true);
  });

  // The crossings until the ice is at its fastest, and then courses at that pace: a few, or with VITE_JOURNEY=all every one, which takes a minute. Do that when courses are made in another way.
  const used = [...Array.from({ length: 7 }, (_, n) => n + 1), ...SEEDS.map((_, n) => n + 2 + SEEDS.length).filter((_, n) => import.meta.env.VITE_JOURNEY === 'all' || n % 9 === 8)];
  for (let part = 0; part < 4; part++) test(`every crossing can be made with its faster ice, part ${part + 1}`, () => {
    for (const crossing of used.filter((_, n) => n % 4 === part)) {
      const { seed, course } = crossingCourse(crossing), made = quicken(generateCourse(seed, 10, course), paceOf(crossing));
      expect(courseProblem(made), `crossing ${crossing}, seed ${seed}`).toBeNull();
    }
  }, 60_000);

  test('the ice drifts faster, up to a limit, along the same paths', () => {
    expect([1, 2, 4].map(paceOf)).toEqual([1, 1.1, 1.3]); expect(paceOf(99)).toBe(FASTEST);
    const course = generateCourse(1, 10, 'varied-v3'), fast = quicken(course, 1.6); expect(quicken(course, 1)).toBe(course);
    course.floes.forEach((f, n) => { const a = floePose(fast.floes[n]!, 5), b = floePose(f, 8); expect(a.x).toBeCloseTo(b.x, 9); expect(a.z).toBeCloseTo(b.z, 9); expect(a.yaw).toBeCloseTo(b.yaw, 9); });
  });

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
