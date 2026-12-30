import { describe, expect, test } from 'vitest';
import { canonicalCourseIdentity } from '../src/simulation/course-identity';
import { fishPose } from '../src/simulation/course';
import { createGame, idleControls, stepGame } from '../src/simulation/simulation';
import { sha256 } from '../e2e/runtime-evidence.mjs';
import { advanceReplayOracle, divergence, requireReplayCourse } from '../e2e/replay-contract';
import { makeCourse, makeFloe } from './helpers';

const fixture = () => ({ ...makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7)]), seed: 20261227,
  fish: [{ id: 0, gap: 0, center: { x: 0, z: 3.5 }, heading: 0, span: 1.2, period: 4, offset: 0 }] });
const digest = (course: ReturnType<typeof fixture>) => sha256(canonicalCourseIdentity(course, 'legacy-v1'));

describe('VPT-01I exact static course identity and independent replay inputs', () => {
  test('canonical identity preserves array order and exact numeric data, not object key order', () => {
    const course = fixture();
    const reordered = { fish: course.fish.map(f => ({ ...f, center: { z: f.center.z, x: f.center.x } })),
      floes: course.floes, seed: course.seed };
    expect(digest(reordered)).toBe(digest(course));
    expect(digest({ ...course, floes: [...course.floes].reverse() })).not.toBe(digest(course));
    expect(digest({ ...course, seed: course.seed + 1 })).not.toBe(digest(course));
    const subtle = { ...course, fish: [{ ...course.fish[0]!, center: { x: 1e-12, z: 3.5 } }] };
    expect(() => requireReplayCourse(subtle, course)).not.toThrow();
    expect(digest(subtle)).not.toBe(digest(course));
    expect(sha256(canonicalCourseIdentity(course, 'curved-v2'))).not.toBe(digest(course));
    expect(() => digest({ ...course, fish: [{ ...course.fish[0]!, span: Infinity }] })).toThrow('Non-finite');
    const before = digest(course);
    expect(fishPose(course.fish[0]!, 1)).not.toEqual(fishPose(course.fish[0]!, 0));
    const state = createGame(course);
    stepGame(course, state, idleControls());
    expect(digest(course)).toBe(before);
  });

  test('exact discrete course identifiers and nested nonfinite data are never accepted', () => {
    const course = fixture();
    const fractional = { ...course, fish: [{ ...course.fish[0]!, id: 1e-12 }] };
    expect(() => requireReplayCourse(fractional, course)).toThrow('course.fish.0.id');
    const wrongGap = { ...course, fish: [{ ...course.fish[0]!, gap: 1e-12 }] };
    expect(() => requireReplayCourse(wrongGap, course)).toThrow('course.fish.0.gap');
    const malformed = { nested: { value: NaN } };
    expect(divergence(malformed, malformed)).toContain('nested.value');
    expect(divergence(new Array(2), new Array(1))).toContain('array length');
  });

  test('small observed control differences do not become the independent oracle input', () => {
    const course = fixture(), planned = idleControls(), observed = { ...planned, moveX: 1e-10 };
    const exact = createGame(course), browserState = createGame(course), oracle = createGame(course);
    stepGame(course, exact, planned);
    stepGame(course, browserState, observed);
    expect(browserState).not.toEqual(exact);
    advanceReplayOracle(course, oracle, planned, observed, browserState);
    expect(oracle).toEqual(exact);
  });

  test('rejects altered discrete input, a skipped tick, and a divergent state', () => {
    const course = fixture(), planned = idleControls(), state = createGame(course);
    stepGame(course, state, planned);
    expect(() => advanceReplayOracle(course, createGame(course), planned, { ...planned, charge: true }, state)).toThrow('control.charge');
    expect(() => advanceReplayOracle(course, createGame(course), planned, planned, { ...state, tick: 2 })).toThrow('observed replay tick');
    expect(() => advanceReplayOracle(course, createGame(course), planned, planned, { ...state, energy: state.energy - 0.1 })).toThrow('state.energy');
    const ended = { ...createGame(course), outcome: 'arrived' as const };
    expect(() => advanceReplayOracle(course, ended, planned, planned, state)).toThrow('did not advance');
  });
});
