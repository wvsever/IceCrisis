import { expect, test } from 'vitest';
import { courseProblem, generateCourse } from '../src/world/generate';

test.each([1, 2, 3, 4])('seed %i gives a course that passes the full check', (seed) => {
  expect(courseProblem(generateCourse(seed))).toBeNull();
});
