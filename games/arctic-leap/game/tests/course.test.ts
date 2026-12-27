import { describe, expect, test } from 'vitest';
import { DT, FISH, JUMP } from '../src/simulation/constants';
import { fishPose, floeTop } from '../src/simulation/course';
import { courseProblem, DEFAULT_SEED, findHop, FLOE_COUNT, generateCourse } from '../src/world/generate';
import { createGame, idleControls, predictJump, stepGame } from '../src/simulation/simulation';
import { defaultCourse, makeCourse, makeFloe, standAt } from './helpers';

describe('course', () => {
  test('has ten floes, nine fish, and is the same for the same seed', () => {
    const course = defaultCourse();
    expect(course.floes).toHaveLength(FLOE_COUNT);
    expect(course.fish).toHaveLength(FLOE_COUNT - 1);
    expect(generateCourse(DEFAULT_SEED)).toEqual(course);
    expect(generateCourse(1).floes).not.toEqual(course.floes);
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
      const from = course.floes[fish.id]!, to = course.floes[fish.id + 1]!;
      for (const base of [5, 47]) {
        let catchable = 0;
        for (let start = base; start < base + fish.period; start += step) {
          const tick = Math.round(start / DT), hop = findHop(course, from, to, tick * DT)!;
          for (let press = 6; press < 48; press += 6) {
            const state = createGame(course);
            state.tick = tick;
            standAt(course, state, from.id, hop.from);
            state.bear.charge = hop.charge;
            for (let i = 0; i < 90 && (i === 0 || state.bear.mode === 'air'); i++) stepGame(course, state, { ...idleControls(), aimYaw: hop.yaw, catch: i === press });
            if (state.score.fish === 1 && state.bear.floe === to.id) { catchable += step; break; }
          }
        }
        expect(catchable, `fish ${fish.id}`).toBeGreaterThanOrEqual(0.5);
      }
    }
  });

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
