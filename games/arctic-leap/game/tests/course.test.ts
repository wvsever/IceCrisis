import { describe, expect, test, vi } from 'vitest';
import { DT, FISH, JUMP } from '../src/simulation/constants';
import { catchable, fishPose, floeTop } from '../src/simulation/course';
import { courseProblem, DEFAULT_SEED, findHop, FLOE_COUNT, gapBetween, generateCourse } from '../src/world/generate';
import { createGame, idleControls, predictJump, stepGame } from '../src/simulation/simulation';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { defaultCourse, makeCourse, makeFloe, standAt } from './helpers';

describe('course', () => {
  test('has ten floes, two fish in each of the nine gaps, and is the same for the same seed', () => {
    const course = defaultCourse();
    expect(course.floes).toHaveLength(FLOE_COUNT);
    expect(course.fish.map((f) => f.gap)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(course.fish.map((f) => f.id)).toEqual(course.fish.map((_, i) => i));
    expect(catchable(course)).toBe(FLOE_COUNT - 1);
    expect(generateCourse(DEFAULT_SEED)).toEqual(course);
    expect(generateCourse(1).floes).not.toEqual(course.floes);
  });

  test('closest points remain stable under last-bit distance rounding', () => {
    const [a, b] = defaultCourse().floes;
    const times = Array.from({ length: 12 }, (_, i) => i * 5.3);
    const baseline = times.map(time => gapBetween(a!, b!, time));
    const hypot = Math.hypot;
    let call = 0;
    const spy = vi.spyOn(Math, 'hypot').mockImplementation((...values) =>
      hypot(...values) * (1 + (++call % 2 ? Number.EPSILON : -Number.EPSILON)));
    try {
      times.forEach((time, i) => {
        const actual = gapBetween(a!, b!, time), expected = baseline[i]!;
        expect(actual.distance).toBeCloseTo(expected.distance, 8);
        expect(actual.from.x).toBeCloseTo(expected.from.x, 8);
        expect(actual.from.z).toBeCloseTo(expected.from.z, 8);
        expect(actual.to.x).toBeCloseTo(expected.to.x, 8);
        expect(actual.to.z).toBeCloseTo(expected.to.z, 8);
      });
    } finally { spy.mockRestore(); }
  });

  test('incident edge normal is stable at a corner under local/world rounding', () => {
    for (const shape of Object.values(FLOE_SHAPES)) {
      for (const point of shape.outline) {
        const expected = edgeInfo(shape.outline, point.x, point.z);
        expect(expected.inset).toBeCloseTo(0, 10);
        for (const dx of [-1e-13, 1e-13]) for (const dz of [-1e-13, 1e-13]) {
          const actual = edgeInfo(shape.outline, point.x + dx, point.z + dz);
          expect(actual.nx).toBe(expected.nx);
          expect(actual.nz).toBe(expected.nz);
          expect(actual.inset).toBeCloseTo(0, 10);
        }
      }
    }
    const square = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }];
    const point = edgeInfo(square, -1e-12, 0);
    expect(point.inset).toBe(-1e-12);
    expect(point.nx).toBeCloseTo(0, 12);
    expect(point.nz).toBe(1);
  });

  test('the whole default course stays separate and jumpable in both directions for four minutes', () => {
    expect(courseProblem(defaultCourse())).toBeNull();
  });

  test('impossible courses are rejected', () => {
    expect(courseProblem(makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 12)]))).toMatch(/too wide/);
    expect(courseProblem(makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 5)]))).toMatch(/too close/);
  });

  test('every fish can be caught, for at least 0.5 s of each cycle, on a good jump to the next floe', () => {
    const course = defaultCourse(), step = 0.1;
    for (const fish of course.fish) {
      const from = course.floes[fish.gap]!, to = course.floes[fish.gap + 1]!;
      for (const base of [5, 47]) {
        let time = 0;
        for (let start = base; start < base + fish.period; start += step) {
          const tick = Math.round(start / DT), hop = findHop(course, from, to, tick * DT)!;
          for (let press = 6; press < 48; press += 6) {
            const state = createGame(course);
            state.tick = tick;
            standAt(course, state, from.id, hop.from);
            state.bear.charge = hop.charge;
            for (let i = 0; i < 90 && (i === 0 || state.bear.mode === 'air'); i++) stepGame(course, state, { ...idleControls(), aimYaw: hop.yaw, catch: i === press });
            if (state.score.fish === 1 && state.bear.floe === to.id) { time += step; break; }
          }
        }
        expect(time, `fish ${fish.id}`).toBeGreaterThanOrEqual(0.5);
      }
    }
  });

  test('the two fish of a gap never leap together, keep apart, and halve the wait', () => {
    const { fish } = defaultCourse();
    for (const first of fish.slice(0, 9)) {
      const second = fish.find((f) => f.gap === first.gap && f !== first)!;
      let wait = 0, longest = 0;
      for (let t = 0; t < 3 * first.period; t += DT) {
        const a = fishPose(first, t), b = fishPose(second, t);
        expect(a.phase === 'leap' && b.phase === 'leap').toBe(false);
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.3);
        wait = a.phase === 'leap' || b.phase === 'leap' ? 0 : wait + DT;
        longest = Math.max(longest, wait);
      }
      expect(longest).toBeLessThan(first.period / 2 - FISH.leapTime + 2 * DT);
    }
  });

  test('the second fish keeps clear of the ice on other courses too', () => {
    for (const seed of [1, 2, 3]) expect(courseProblem(generateCourse(seed)), `seed ${seed}`).toBeNull();
  }, 30_000);

  test('a full charge overshoots on most hops, where a chosen charge lands well inside', () => {
    const course = defaultCourse();
    let hops = 0, tooFar = 0;
    for (let i = 0; i + 1 < course.floes.length; i++) for (let t = 0; t < 60; t += 6) {
      const from = course.floes[i]!, hop = findHop(course, from, course.floes[i + 1]!, t)!;
      expect(hop.prediction.inset).toBeGreaterThan(JUMP.uncertainMargin);
      hops++;
      if (predictJump(course, t, from, { ...hop.from, y: floeTop(from) }, 1, hop.yaw, Math.PI / 4).floe !== i + 1) tooFar++;
    }
    expect(tooFar / hops).toBeGreaterThan(0.5);
  });

  test('fish give a cue for a full second before each leap', () => {
    const fish = defaultCourse().fish[0]!;
    let cue = 0;
    for (let t = 0; t < 20; t += DT) {
      const { phase } = fishPose(fish, t);
      if (phase === 'cue') cue += DT;
      if (phase === 'leap' && cue) { if (t > 6) expect(cue).toBeCloseTo(FISH.cueTime, 1); cue = 0; }
    }
  });
});
