import { describe, expect, test } from 'vitest';
import { MODEL_IDS, modelsFor } from '../src/assets/ids';
import { JUMP } from '../src/simulation/constants';
import { FLOE_MODELS } from '../src/simulation/shapes';
import { courseProblem, courseProfile, DEFAULT_SEED, findHop, GAP, gapBetween, generateCourse, isCourseProfile, LAUNCH_SEED } from '../src/world/generate';
import { buildCourseWitness } from '../src/world/course-witness';

const varied = (seed: number) => generateCourse(seed, 10, 'varied-v3');

describe('courses with all five kinds of floe', () => {
  test('a player who asks for no course gets one; every other seed keeps the course it had', () => {
    expect(courseProfile(LAUNCH_SEED)).toBe('varied-v3');
    expect(generateCourse(LAUNCH_SEED)).toEqual(varied(LAUNCH_SEED));
    expect(courseProfile(DEFAULT_SEED)).toBe('legacy-v1');
    expect(courseProfile(3)).toBe('curved-v2');
    for (const name of ['legacy-v1', 'curved-v2', 'varied-v3']) expect(isCourseProfile(name)).toBe(true);
    for (const name of [undefined, null, '', 'varied', 'toString']) expect(isCourseProfile(name)).toBe(false);
  });

  test('only the models of a course are loaded', () => {
    expect(modelsFor(generateCourse(LAUNCH_SEED))).toEqual([...MODEL_IDS]);
    expect(modelsFor(generateCourse(DEFAULT_SEED))).toEqual(['polar-bear-cub', 'arctic-fish', 'ice-floe-a', 'ice-floe-b', 'iceberg']);
  });

  // Five batches, so that they can run beside each other and one failure names its seeds.
  test.each([1, 11, 21, 31, 41])('ten courses from seed %i on pass the full check, with every hop possible in both directions', (first) => {
    for (let seed = first; seed < first + 10; seed++) {
      const course = varied(seed), models = course.floes.map((f) => f.model);
      expect(courseProblem(course), `seed ${seed}`).toBeNull();
      expect(varied(seed)).toEqual(course);
      expect(course.floes.map((f) => f.id)).toEqual(models.map((_, i) => i));
      expect(course.fish).toHaveLength(18);
      expect(new Set(models.slice(0, 5)).size).toBe(FLOE_MODELS.length);
      expect(new Set(models.slice(5)).size).toBe(FLOE_MODELS.length);
      expect(models.every((m, i) => m !== models[i + 1])).toBe(true);
      for (let i = 0; i < 9; i++) for (const t of [3, 101]) {
        const from = course.floes[i]!, to = course.floes[i + 1]!, { distance } = gapBetween(from, to, t);
        expect(distance).toBeGreaterThanOrEqual(GAP.min);
        expect(distance).toBeLessThanOrEqual(GAP.max);
        expect(findHop(course, from, to, t)!.prediction.inset).toBeGreaterThan(JUMP.uncertainMargin);
      }
    }
  }, 120_000);

  test.each([1, 2, 3, 4])('seed %i can be crossed from start to finish with real controls', (seed) => {
    const course = varied(seed), witness = buildCourseWitness(course);
    expect(witness.problem).toBeNull();
    expect(witness.landed).toEqual(course.floes.map((f) => f.id));
    expect(witness.minimumLandingInset).toBeGreaterThanOrEqual(JUMP.uncertainMargin);
  }, 60_000);
});
