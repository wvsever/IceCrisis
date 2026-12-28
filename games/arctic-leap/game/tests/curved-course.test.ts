import { describe, expect, test } from 'vitest';
import { DT, JUMP } from '../src/simulation/constants';
import { floePose, toLocal } from '../src/simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { createGame, idleControls, stepGame } from '../src/simulation/simulation';
import { courseProblem, courseProfile, DEFAULT_SEED, findHop, gapBetween, generateCourse } from '../src/world/generate';
import { makeCourse, makeFloe, standAt } from './helpers';

describe('VP-04 curved courses', () => {
  test('the original default seed still selects the ten-floe legacy profile', () => {
    expect(courseProfile(DEFAULT_SEED)).toBe('legacy-v1');
    expect(courseProfile(1)).toBe('curved-v2');
    expect(generateCourse(DEFAULT_SEED)).toEqual(generateCourse(DEFAULT_SEED, 10, 'legacy-v1'));
  }, 120_000);

  test.each([1, 2, 3])('seed %i has a curved, validated ten-floe completion chain', (seed) => {
    const course = generateCourse(seed);
    expect(course.seed).toBe(seed);
    expect(course.floes).toHaveLength(10);
    // Two fish in every gap.
    const gaps = Array.from({ length: 9 }, (_, i) => i);
    expect(course.fish.map((f) => f.gap)).toEqual([...gaps, ...gaps]);
    expect(course.fish.map((f) => f.id)).toEqual(course.fish.map((_, i) => i));
    expect(courseProblem(course)).toBeNull();
    const bearings = course.floes.slice(1).map((f, i) => {
      const a = course.floes[i]!.anchor;
      return Math.atan2(f.anchor.x - a.x, f.anchor.z - a.z);
    });
    expect(Math.max(...bearings) - Math.min(...bearings)).toBeGreaterThan(1);
    expect(course.floes.every((f, i) => f.id === i)).toBe(true);
    // Centres are safely inside actual collision polygons, including spawn and finish.
    for (const f of course.floes) {
      expect(edgeInfo(FLOE_SHAPES[f.model].outline, 0, 0).inset).toBeGreaterThan(JUMP.uncertainMargin);
    }
    // Replay individual sampled solver witnesses with the same authoritative tick update.
    // These are prepared launch states, not a proof of a continuous controller-input route.
    for (const seconds of [8, 72]) for (let i = 0; i < 9; i++) {
      const state = createGame(course);
      state.tick = Math.round(seconds / DT);
      const from = course.floes[i]!, to = course.floes[i + 1]!;
      const hop = findHop(course, from, to, state.tick * DT)!;
      expect(hop).not.toBeNull();
      standAt(course, state, from.id, hop.from);
      const local = toLocal(floePose(from, state.tick * DT), hop.from.x, hop.from.z);
      expect(edgeInfo(FLOE_SHAPES[from.model].outline, local.x, local.z).inset).toBeGreaterThanOrEqual(-1e-8);
      state.bear.charge = hop.charge;
      for (let tick = 0; tick < 180; tick++) {
        stepGame(course, state, { ...idleControls(), aimYaw: hop.yaw });
        if (state.bear.mode !== 'air') break;
      }
      expect(state.bear.mode).toBe('ice');
      expect(state.bear.floe).toBe(to.id);
    }
  }, 120_000);

  test('curved generation is deterministic and supports explicit legacy selection', () => {
    const a = generateCourse(7, 3, 'curved-v2');
    expect(generateCourse(7, 3, 'curved-v2')).toEqual(a);
    expect(generateCourse(7, 3, 'legacy-v1').floes).not.toEqual(a.floes);
    expect(() => generateCourse(7, 11, 'curved-v2')).toThrow(RangeError);
  }, 120_000);

  test('intersecting or contained collision outlines have zero water gap', () => {
    const a = makeFloe(0, 0, 0), b = makeFloe(1, 0, 0, { heading: Math.PI / 3 });
    expect(gapBetween(a, b, 0).distance).toBe(0);
    expect(courseProblem(makeCourse([a, b]))).toMatch(/too close/);
    const distant = makeFloe(1, 0, 30);
    expect(courseProblem(makeCourse([a, distant]))).toMatch(/too wide/);
  });
});
