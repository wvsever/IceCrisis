import { describe, expect, test } from 'vitest';
import { createScore, recordCatch, recordProgress } from '../src/session/score';
import { DT, FISH, RECOVERY, TICK_RATE } from '../src/simulation/constants';
import { fishPose, type Course, type Fish } from '../src/simulation/course';
import { createRandom } from '../src/simulation/math';
import { climbTarget, idleControls, stepGame, sweptDistance, type Controls, type GameState } from '../src/simulation/simulation';
import { defaultCourse, makeCourse, makeFloe, newGame, run } from './helpers';

const fish = (extra: Partial<Fish> = {}): Fish => ({ id: 0, gap: 0, center: { x: 0, z: 3 }, heading: Math.PI / 2, span: 1.2, period: 4, offset: 0, ...extra });
const splashed = (state: GameState) => {
  Object.assign(state.bear, { mode: 'swim', floe: -1, position: { x: 0, y: -0.35, z: 3.5 } });
  return state;
};

describe('catching', () => {
  const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7), makeFloe(2, 0, 60)], [fish()]);
  /** Puts the bear in mid-air with its mouth on the leaping fish. */
  const beside = (state: GameState, distance = 0) => {
    state.tick = Math.round(0.55 * TICK_RATE);
    const p = fishPose(course.fish[0]!, state.tick * DT);
    Object.assign(state.bear, { mode: 'air', floe: -1, yaw: 0, velocity: { x: 0, y: 0, z: 0 }, position: { x: p.x + distance, y: p.y - 0.55, z: p.z - 0.55 } });
  };

  test('a fish scores once, however often the button is pressed', () => {
    const state = newGame(course);
    beside(state);
    let catches = 0;
    for (let i = 0; i < 90; i++) {
      if (state.bear.mode === 'air' && i % 2) beside(state);
      stepGame(course, state, { ...idleControls(), catch: true });
      catches += state.events.filter((e) => e.type === 'catch').length;
    }
    expect(catches).toBe(1);
    expect(state.score.points).toBe(10);
    expect(state.score.fish).toBe(1);
  });

  test('a gap gives one catch: its other fish cannot be caught any more, the next gap still can', () => {
    const three = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7), makeFloe(2, 0, 60)], [fish(), fish({ id: 1, offset: 2 }), fish({ id: 2, gap: 1 })]);
    const state = newGame(three);
    beside(state);
    // Both fish that leap now are in reach, of different gaps.
    run(three, state, { catch: true }, 1);
    expect(state.score.fish).toBe(2);
    expect(state.caught).toEqual([true, true, true]);

    const again = newGame(three);
    again.caught = [true, true, false];
    beside(again);
    again.tick += 2 * TICK_RATE;
    run(three, again, { catch: true }, 1);
    expect(again.score.fish).toBe(0);
  });

  test('needs a press, proximity, a leaping fish and an airborne bear', () => {
    const attempt = (setup: (s: GameState) => void, controls: Partial<Controls>) => {
      const state = newGame(course);
      beside(state);
      setup(state);
      run(course, state, controls, 1);
      return state.score.fish;
    };
    expect(attempt(() => {}, { catch: true })).toBe(1);
    expect(attempt(() => {}, {})).toBe(0);
    expect(attempt((s) => beside(s, 0.9), { catch: true })).toBe(0);
    expect(attempt((s) => { s.tick = 2.5 * TICK_RATE; }, { catch: true })).toBe(0);
    expect(attempt((s) => { s.bear.mode = 'ice'; s.bear.floe = 0; }, { catch: true })).toBe(0);
  });

  test('a fast pass between two ticks is still noticed', () => {
    const o = { x: 0, y: 0, z: 0 };
    expect(sweptDistance({ x: -5, y: 0, z: 0.1 }, { x: 5, y: 0, z: 0.1 }, o, o)).toBeCloseTo(0.1, 9);
  });

  test('the fish path is continuous and its leap returns to the water', () => {
    const f = fish({ offset: 1.3 });
    for (let t = 0; t < 8; t += DT) {
      const a = fishPose(f, t), b = fishPose(f, t + DT);
      expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.15);
    }
    expect(fishPose(fish(), FISH.leapTime / 2).y).toBeGreaterThan(1.4);
  });
});

describe('score', () => {
  test('streak multiplier is capped at four', () => {
    const score = createScore(0);
    expect([1, 2, 3, 4, 5, 6].map(() => recordCatch(score))).toEqual([10, 20, 30, 40, 40, 40]);
  });
  test('forward progress counts once, not backtracking', () => {
    const score = createScore(2);
    for (const z of [2, 5.5, 3, 5.9, 1, 7]) recordProgress(score, z);
    expect(score.points).toBe(5);
  });
});

describe('recovery', () => {
  const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7), makeFloe(2, 0, 60)]);

  test('a missed jump ends in the water, and the bear can swim back and climb out', () => {
    const state = newGame(course);
    state.score.streak = 3;
    run(course, state, { aimYaw: Math.PI / 2, moveX: 1 }, 120);
    run(course, state, { aimYaw: Math.PI / 2, charge: true }, 10);
    const events = run(course, state, { aimYaw: Math.PI / 2 }, 90);
    expect(events.map((e) => e.type)).toEqual(['launch', 'splash']);
    expect(state.score.streak).toBe(0);
    run(course, state, { moveX: -1 }, 180, () => climbTarget(course, state) === 0);
    expect(climbTarget(course, state)).toBe(0);
    run(course, state, { climb: true }, Math.ceil(RECOVERY.climbTime * TICK_RATE) + 1);
    expect(state.bear.mode).toBe('ice');
    expect(state.bear.floe).toBe(0);
    expect(state.outcome).toBeNull();
    const energy = state.energy;
    run(course, state, {}, 60);
    expect(state.energy).toBeGreaterThan(energy);
  });

  test('climbing needs the key and an edge within reach', () => {
    const state = splashed(newGame(course));
    run(course, state, {}, 30);
    expect(state.bear.mode).toBe('swim');
    state.bear.position.x = 9;
    run(course, state, { climb: true }, 1);
    expect(state.bear.mode).toBe('swim');
  });

  test('the run ends when the energy is gone, and then stays ended', () => {
    const state = splashed(newGame(course));
    run(course, state, {}, RECOVERY.energy * TICK_RATE - 2);
    expect(state.outcome).toBeNull();
    run(course, state, {}, 4);
    expect(state.outcome).toBe('exhausted');
    const frozen = structuredClone(state);
    run(course, state, { climb: true, moveX: 1 }, 1);
    expect(state).toEqual({ ...frozen, events: [] });
  });

  test('from anywhere a jump can end, the bear can reach ice before its energy runs out', () => {
    const real = defaultCourse(), random = createRandom(3);
    for (let n = 0; n < 40; n++) {
      const state = newGame(real), floe = real.floes[Math.floor(random() * 10)]!.anchor, angle = random() * 2 * Math.PI;
      state.tick = Math.floor(random() * 6000);
      // Longest jump from the ice edge, straight out to sea.
      Object.assign(state.bear, { mode: 'swim', floe: -1, position: { x: floe.x + Math.sin(angle) * 12, y: -0.35, z: floe.z + Math.cos(angle) * 12 } });
      for (let i = 0; i < RECOVERY.energy * TICK_RATE && state.bear.mode !== 'ice'; i++) {
        const { x, z } = state.bear.position;
        stepGame(real, state, { ...idleControls(), climb: true, moveX: floe.x - x, moveZ: floe.z - z });
      }
      expect(state.bear.mode).toBe('ice');
    }
  });
});

describe('determinism', () => {
  const play = (course: Course, seed: number) => {
    const state = newGame(course), random = createRandom(seed), controls = idleControls(), log: string[] = [];
    for (let i = 0; i < 60 * TICK_RATE; i++) {
      if (i % 20 === 0) Object.assign(controls, { moveX: random() * 2 - 1, moveZ: random() * 2 - 0.6, aimYaw: random() - 0.5, charge: random() < 0.6, climb: random() < 0.7 });
      controls.catch = random() < 0.05;
      stepGame(course, state, controls);
      for (const e of state.events) log.push(`${state.tick} ${e.type}`);
    }
    return { state, log };
  };
  test('the same controls give exactly the same run; different controls do not', () => {
    const a = play(defaultCourse(), 5), b = play(defaultCourse(), 5), c = play(defaultCourse(), 6);
    expect(a).toEqual(b);
    expect(a.log.length).toBeGreaterThan(10);
    expect(c.log).not.toEqual(a.log);
  });
});
