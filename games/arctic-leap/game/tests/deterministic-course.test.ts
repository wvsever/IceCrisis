import { describe, expect, test, vi } from 'vitest';
import { fishPose } from '../src/simulation/course';
import { createGame, idleControls, stepGame, timeOf } from '../src/simulation/simulation';
import { DEFAULT_SEED, gapBetween, generateCourse } from '../src/world/generate';
import { requireReplayCourse, divergence } from '../e2e/replay-contract';
import { makeFloe } from './helpers';

describe('VPT-01I independent deterministic course regression (#701)', () => {
  test('parallel-edge closest points retain the same representative under rounding perturbations', () => {
    const heading = 0.1;
    const a = makeFloe(0, 0, 0, { heading });
    const b = makeFloe(1, 7 * Math.sin(heading), 7 * Math.cos(heading), { heading });
    const baseline = gapBetween(a, b, 0);
    // The top edge of A and bottom edge of B are parallel. First traversal
    // representative is fixed even though several point pairs have equal distance.
    expect(baseline.distance).toBeCloseTo(2.398, 10);
    expect(baseline.from.x).toBeCloseTo(1.2692032041723285, 10);
    expect(baseline.from.z).toBeCloseTo(2.202293401551822, 10);
    expect(baseline.to.x).toBeCloseTo(1.5086037372914223, 10);
    expect(baseline.to.z).toBeCloseTo(4.588313389888528, 10);
    const original = Math.hypot;
    for (const sign of [-1, 1]) {
      let calls = 0;
      // Model a few ULPs of runtime-dependent rounding, not a physical displacement.
      const spy = vi.spyOn(Math, 'hypot').mockImplementation((...values: number[]) =>
        original(...values) * (1 + sign * (++calls % 2 ? 1 : -1) * 4 * Number.EPSILON));
      let observed: ReturnType<typeof gapBetween>;
      try { observed = gapBetween(a, b, 0); } finally { spy.mockRestore(); }
      expect(divergence(observed, baseline, 'gap')).toBeNull();
    }
    const moved = makeFloe(1, b.anchor.x + 0.1 * Math.sin(heading),
      b.anchor.z + 0.1 * Math.cos(heading), { heading });
    expect(gapBetween(a, moved, 0).distance).toBeCloseTo(2.498, 10);
  });

  test('independent default-seed courses match; real static differences fail before replay', () => {
    const planned = generateCourse(DEFAULT_SEED);
    const actual = generateCourse(DEFAULT_SEED);
    expect(() => requireReplayCourse(actual, planned)).not.toThrow();
    expect(JSON.stringify(actual)).toBe(JSON.stringify(planned));
    const wrongSeed = { ...actual, seed: DEFAULT_SEED + 1 };
    expect(() => requireReplayCourse(wrongSeed, planned)).toThrow('seed mismatch');
    const changedFish = { ...actual, fish: actual.fish.map((fish, i) => i === 0 ?
      { ...fish, center: { ...fish.center, x: fish.center.x + 0.02029268692185225 } } : fish) };
    expect(() => requireReplayCourse(changedFish, planned)).toThrow('course.fish.0.center.x');
    const changedOffset = { ...actual, fish: actual.fish.map((fish, i) => i === 0 ?
      { ...fish, offset: fish.offset + 0.1 } : fish) };
    expect(() => requireReplayCourse(changedOffset, planned)).toThrow('course.fish.0.offset');

    // Advancing the authoritative clock changes dynamic fish observations, never
    // the static course. Same independent seeds and inputs give the same states.
    const state = createGame(actual), oracle = createGame(planned);
    const before = JSON.stringify(actual);
    const initialPose = fishPose(actual.fish[0]!, 0);
    for (let tick = 1; tick <= 60; tick++) {
      const control = idleControls();
      stepGame(actual, state, control);
      stepGame(planned, oracle, control);
      expect(state.tick).toBe(tick);
      expect(divergence(state, oracle, 'state', 0)).toBeNull();
      expect(fishPose(actual.fish[0]!, timeOf(state))).toEqual(fishPose(planned.fish[0]!, timeOf(oracle)));
    }
    expect(fishPose(actual.fish[0]!, timeOf(state))).not.toEqual(initialPose);
    expect(JSON.stringify(actual)).toBe(before);
    expect(() => requireReplayCourse(actual, planned)).not.toThrow();
  }, 120_000);
});
