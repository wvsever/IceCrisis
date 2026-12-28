import { describe, expect, test } from 'vitest';
import { BEAR, CATCH, DT, GRAVITY, JUMP, RECOVERY, TICK_RATE } from '../src/simulation/constants';
import { fishPose, floePose, toLocal, type Course, type Fish, type Floe } from '../src/simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { previewJump, stepAir, type GameState } from '../src/simulation/simulation';
import { courseProblem } from '../src/world/generate';
import { defaultCourse, makeCourse, makeFloe, newGame, run, standAt } from './helpers';

const outline = FLOE_SHAPES['ice-floe-a'].outline, top = FLOE_SHAPES['ice-floe-a'].top;
const insetOn = (floe: Floe, state: GameState) => {
  const p = toLocal(floePose(floe, state.tick * DT), state.bear.position.x, state.bear.position.z);
  return edgeInfo(outline, p.x, p.z).inset;
};
const fly = (state: GameState, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0) =>
  Object.assign(state.bear, { mode: 'air', floe: -1, yaw: 0, position: { x, y, z }, velocity: { x: vx, y: vy, z: vz } });
const swim = (state: GameState, x: number, z: number) =>
  Object.assign(state.bear, { mode: 'swim', floe: -1, position: { x, y: BEAR.swimHeight, z } });

describe('flight', () => {
  test('touchdown is evaluated where and when the bear crosses the ice height', () => {
    const v = 1.5, floe = makeFloe(0, 0, 0, { driftX: { amplitude: 1, rate: v, phase: 0 } }), course = makeCourse([floe, makeFloe(1, 0, 60)]);
    // Falling 2 m/s from 1 cm above the ice: the crossing is 0.3 of the way through the tick (gravity adds 0.05 m/s on average).
    const drop = 2 * DT + (GRAVITY * DT * DT) / 2, f = 0.01 / drop;
    const result = stepAir(course, 0, { x: 0, y: top + 0.01, z: 0 }, { x: 6, y: -2, z: 0 });
    expect(result.type).toBe('landed');
    if (result.type === 'landed') expect(result.local.x).toBeCloseTo(6 * f * DT - Math.sin(v * f * DT), 9);
  });

  test('a low flight into the side of the ice stops there and ends in the water', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]), state = newGame(course);
    fly(state, 0, 0.2, -3.2, 0, 0.5, 6);
    let deepest = -Infinity;
    const events = run(course, state, {}, 60, () => { deepest = Math.max(deepest, insetOn(course.floes[0]!, state)); return state.bear.mode === 'swim'; });
    expect(events.map((e) => e.type)).toEqual(['splash']);
    expect(deepest).toBeLessThanOrEqual(-JUMP.edgeForgiveness + 1e-9);
    expect(state.bear.position.z).toBeLessThan(0);
    // The ice takes the speed as well as blocking the way.
    const velocity = { x: 0, y: 0.5, z: 6 }, position = { x: 0, y: 0.2, z: -2.6 };
    stepAir(course, 0, position, velocity);
    expect(velocity.z).toBeCloseTo(0, 9);
  });

  test('a landing just inside the edge is previewed as uncertain', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]), state = newGame(course);
    standAt(course, state, 0, { x: 0, z: 1.65 });
    run(course, state, { charge: true }, 1);
    const near = previewJump(course, state, 0, JUMP.maxAngle)!;
    expect(near.floe).toBe(0);
    expect(near.inset).toBeGreaterThan(0);
    expect(near.inset).toBeLessThan(JUMP.uncertainMargin);
    expect(near.verdict).toBe('uncertain');
  });

  test('a quick jump backwards turns the bear in the air instead of flipping it', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]), state = newGame(course), aim = { aimYaw: 3 };
    run(course, state, { ...aim, charge: true }, 1);
    let last = state.bear.yaw, fastest = 0;
    run(course, state, aim, 25, () => { fastest = Math.max(fastest, Math.abs(state.bear.yaw - last)); last = state.bear.yaw; return false; });
    expect(fastest).toBeLessThanOrEqual(BEAR.turnRate * DT + 1e-9);
    expect(state.bear.yaw).toBeCloseTo(3, 1);
  });
});

describe('charging', () => {
  test('Space pressed before touchdown starts the next charge on landing', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]), state = newGame(course);
    fly(state, 0, top + 0.5, 0);
    run(course, state, { charge: true }, 60);
    expect(state.bear.mode).toBe('ice');
    expect(state.bear.charge).toBeGreaterThan(0.3);
  });
  test('and before a climb ends', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]), state = newGame(course);
    swim(state, 0, -2.9);
    run(course, state, { climb: true, charge: true }, Math.ceil(RECOVERY.climbTime * TICK_RATE) + 20);
    expect(state.bear.charge).toBeGreaterThan(0.2);
  });
});

describe('catch timing', () => {
  const fish: Fish = { id: 0, gap: 0, center: { x: 0, z: 0 }, heading: Math.PI / 2, span: 1.2, period: 4, offset: 0 };
  const course: Course = makeCourse([makeFloe(0, 40, 0), makeFloe(1, 0, 60)], [fish]);
  const at = (tick: number) => fishPose(fish, tick * DT);
  /** Bear whose mouth is at this offset from the fish. */
  const beside = (state: GameState, dx: number, vx = 0) => {
    const p = at(state.tick);
    fly(state, p.x + dx, p.y - BEAR.mouthUp, p.z - BEAR.mouthForward, vx);
  };

  test('a snap works for its window and no longer, and cannot be repeated at once', () => {
    const attempt = (waited: number, again: boolean) => {
      const state = newGame(course);
      state.tick = 12;
      beside(state, 5);
      run(course, state, { catch: true }, 1);
      for (let i = 1; i < waited; i++) { beside(state, 5); run(course, state, { catch: again }, 1); }
      beside(state, 0);
      run(course, state, {}, 1);
      return state.score.fish;
    };
    const ticks = Math.round(CATCH.window * TICK_RATE);
    expect(attempt(ticks - 1, false)).toBe(1);
    expect(attempt(ticks + 2, false)).toBe(0);
    expect(attempt(ticks + 2, true)).toBe(0);
  });

  test('a fish passed between two ticks is caught', () => {
    const state = newGame(course);
    state.tick = 30;
    beside(state, -2, 4 * TICK_RATE);
    run(course, state, { catch: true }, 1);
    expect(state.score.fish).toBe(1);
  });

  test('a fish under water cannot be caught', () => {
    const state = newGame(course);
    state.tick = 1;
    expect(at(1).phase).toBe('leap');
    expect(at(2).y).toBeLessThan(0);
    beside(state, 0);
    state.bear.position.y = 0;
    run(course, state, { catch: true }, 1);
    expect(state.score.fish).toBe(0);
  });
});

describe('climbing', () => {
  const moving = makeFloe(0, 0, 0, { driftX: { amplitude: 1, rate: 0.5, phase: 0 }, turn: { amplitude: 0.5, rate: 0.6, phase: 0 } });
  const course = makeCourse([moving, makeFloe(1, 0, 60)]);

  test('ends half a metre inside a drifting floe, costs no energy and never slips', () => {
    const state = newGame(course);
    swim(state, 0, -2.8);
    run(course, state, { climb: true }, 1);
    const energy = state.energy;
    let previous = insetOn(moving, state);
    run(course, state, {}, 200, () => { const inset = insetOn(moving, state); expect(inset).toBeGreaterThanOrEqual(previous - 1e-9); previous = inset; return state.bear.mode === 'ice'; });
    expect(state.energy).toBeGreaterThanOrEqual(energy);
    expect(insetOn(moving, state)).toBeCloseTo(RECOVERY.climbInset, 2);
  });

  test('chooses the nearer of two floes', () => {
    const pair = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 5.8), makeFloe(2, 0, 60)]);
    for (const [z, nearest] of [[2.8, 0], [2.99, 1]] as const) {
      const state = newGame(pair);
      swim(state, 0.4, z);
      run(pair, state, { climb: true }, 1);
      expect(state.bear.floe).toBe(nearest);
    }
  });

  test('swimming against the ice never makes the bear jump sideways', () => {
    const state = newGame(course);
    fly(state, 0, -0.3, -2.54);
    let last = { ...state.bear.position };
    run(course, state, {}, 120, () => {
      const p = state.bear.position;
      expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeLessThan(0.08);
      last = { ...p };
      return false;
    });
    expect(insetOn(moving, state)).toBeLessThanOrEqual(-RECOVERY.bodyClearance + 0.05);
  });
});

test('landing on the last floe ends the run and counts the distance', () => {
  const course = defaultCourse(), state = newGame(course), last = floePose(course.floes[9]!, 0);
  fly(state, last.x, 1, last.z);
  const events = run(course, state, {}, 60);
  expect(state.outcome).toBe('arrived');
  expect(events.at(-1)).toEqual({ type: 'end', outcome: 'arrived' });
  expect(state.score.points).toBe(Math.floor(state.bear.position.z - state.score.startZ));
  expect(state.score.points).toBeGreaterThan(40);
});

describe('courses are rejected when', () => {
  const pair = (second: Partial<Floe>, fish: Fish[] = []) => makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7.4, second)], fish);
  const fish: Fish = { id: 0, gap: 0, center: { x: 0.65, z: 3.7 }, heading: Math.PI / 2, span: 1.2, period: 4, offset: 0 };
  test('nothing is wrong: accepted', () => expect(courseProblem(pair({}, [fish]))).toBeNull());
  test('a fish leaps off the jump line', () => expect(courseProblem(pair({}, [{ ...fish, center: { x: 2, z: 3.7 } }]))).toMatch(/out of reach/));
  test('a fish swims through the ice', () => expect(courseProblem(pair({}, [{ ...fish, heading: 0, span: 6 }]))).toMatch(/hits floe/));
  test('the ice moves away too fast to jump to', () =>
    expect(courseProblem(pair({ driftZ: { amplitude: 0.3, rate: 20, phase: 0 } }))).toMatch(/no jump/));
  test('two floes that are not neighbours collide', () =>
    expect(courseProblem(makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 6.6), makeFloe(2, 5, 1)]))).toMatch(/floes 0 and 2/));
});
