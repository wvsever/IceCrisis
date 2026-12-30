import { describe, expect, test } from 'vitest';
import { JUMP, RECOVERY } from '../src/simulation/constants';
import { generateCourse, DEFAULT_SEED, LAUNCH_SEED } from '../src/world/generate';
import { buildCourseWitness, replayCourseWitness } from '../src/world/course-witness';
import { makeCourse, makeFloe } from './helpers';

describe('VP-04 uninterrupted course witnesses', () => {
  test.each([DEFAULT_SEED, LAUNCH_SEED, 1, 2, 3])('seed %i reaches the finish with actual discrete controls', seed => {
    const course = generateCourse(seed);
    const witness = buildCourseWitness(course, seed === 2);
    expect(witness.problem).toBeNull();
    expect(witness.outcome).toBe('arrived');
    expect(witness.landed).toEqual(course.floes.map(f => f.id));
    expect(witness.minimumLandingInset).toBeGreaterThanOrEqual(JUMP.uncertainMargin);
    expect(witness.minimumEnergy).toBeGreaterThan(0);
    expect(witness.splashes).toBe(seed === 2 ? 1 : 0);
    expect(witness.climbs).toBe(seed === 2 ? 1 : 0);
    if (seed === 2) expect(witness.minimumEnergy).toBeLessThan(RECOVERY.energy);
    expect(witness.controls.some(c => c.charge)).toBe(true);
    const replay = replayCourseWitness(course, witness.controls);
    expect(replay.state.outcome).toBe('arrived');
    expect(replay.state.tick).toBe(witness.controls.length);
    expect(replay.consumed).toBe(witness.controls.length);
    expect(replay.landed).toEqual(witness.landed);
    expect(replay.minimumLandingInset).toBe(witness.minimumLandingInset);
    expect(replay.minimumEnergy).toBe(witness.minimumEnergy);
    expect(replay.splashes).toBe(witness.splashes);
    expect(replay.climbs).toBe(witness.climbs);
    // Removing the final flight inputs must not count as completion.
    expect(replayCourseWitness(course, witness.controls.slice(0, -1)).state.outcome).toBeNull();
  }, 120_000);

  test('a distant destination produces an explicit incomplete witness, not a fabricated landing', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]);
    const witness = buildCourseWitness(course);
    expect(witness.problem).toMatch(/no bounded input launch/);
    expect(witness.outcome).toBeNull();
    expect(witness.landed).toEqual([0]);
    expect(witness.controls).toHaveLength(0);
  });

  test('the solver is deterministic for the same course and recovery selection', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7)]);
    const a = buildCourseWitness(course);
    expect(a.problem).toBeNull();
    expect(buildCourseWitness(course)).toEqual(a);
  });
});
