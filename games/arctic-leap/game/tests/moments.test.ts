import { describe, expect, test } from 'vitest';
import { groundSpeed, groundStride, MomentTracker, sampleGroundStride, strideOver, type Moment, type Paw } from '../src/feedback/moments';
import { BEAR, DT, FISH, RECOVERY } from '../src/simulation/constants';
import { fishPose, type Course, type Fish } from '../src/simulation/course';
import { createGame, idleControls, previewJump, stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import { makeCourse, makeFloe, standAt } from './helpers';

function watch(course: Course, state: GameState, tracker: MomentTracker, controls: Partial<Controls>, ticks: number, done?: () => boolean): Moment[] {
  const found: Moment[] = [];
  for (let i = 0; i < ticks && !done?.(); i++) {
    stepGame(course, state, { ...idleControls(), ...controls });
    found.push(...tracker.step(state));
  }
  return found;
}
const types = (moments: Moment[]) => moments.map((m) => m.type).filter((t) => t !== 'step' && t !== 'stroke');
function setUp(fish: Fish[] = [], gap = 7.5) {
  const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, gap), makeFloe(2, 0, 60)], fish), state = createGame(course);
  return { course, state, tracker: new MomentTracker(course, state) };
}

describe('moments', () => {
  test('a jump: charge, launch and landing, each once and in order', () => {
    const { course, state, tracker } = setUp();
    standAt(course, state, 0, { x: 0, z: 2 });
    const found = watch(course, state, tracker, { charge: true }, 40);
    found.push(...watch(course, state, tracker, {}, 200, () => state.bear.mode === 'ice' && state.bear.floe === 1));
    expect(types(found)).toEqual(['charge-start', 'launch', 'land']);
    const launch = found.find((m) => m.type === 'launch')!, land = found.find((m) => m.type === 'land')!;
    expect(launch).toMatchObject({ floe: 0 });
    expect(land).toMatchObject({ floe: 1 });
    expect((launch as { speed: number }).speed).toBeGreaterThan(2);
    expect((land as { speed: number }).speed).toBeGreaterThan(2);
  });

  test('a full charge is reported once however long it is held, and a cancelled one is not a jump', () => {
    const { course, state, tracker } = setUp();
    expect(types(watch(course, state, tracker, { charge: true }, 200))).toEqual(['charge-start', 'charge-full']);
    expect(types(watch(course, state, tracker, { charge: true, cancel: true }, 1))).toEqual(['charge-cancel']);
    expect(types(watch(course, state, tracker, {}, 10))).toEqual([]);
  });

  test('a fall in the water, the swim, the loss of energy and the climb', () => {
    const { course, state, tracker } = setUp();
    standAt(course, state, 0, { x: 0, z: 2 });
    state.score.streak = 2;
    watch(course, state, tracker, { charge: true }, 2);
    const fall = watch(course, state, tracker, {}, 200, () => state.bear.mode === 'swim');
    expect(types(fall)).toEqual(['launch', 'splash', 'streak-lost']);
    expect(fall.find((m) => m.type === 'splash')!).toMatchObject({ position: { y: 0 } });

    // Out and back, so that there is energy left to reach the ice.
    const half = 60 * RECOVERY.energy * 0.35, swim = [...watch(course, state, tracker, { moveX: 1 }, half), ...watch(course, state, tracker, { moveX: -1 }, half)];
    expect(types(swim)).toEqual(['energy-low']);
    // Two for each loop of the clip, which has 32 intervals at 24 fps.
    const strokeEvents = swim.filter(m => m.type === 'stroke');
    const strokes = strokeEvents.length, expected = ((2 * half) / 60) / (32 / 24 / 2);
    expect(strokeEvents.every(m => m.type === 'stroke' && m.wake !== undefined)).toBe(true);
    expect(strokeEvents.some(m => m.type === 'stroke' && (m.wake?.strength ?? 0) > 0)).toBe(true);
    expect(strokes).toBeGreaterThanOrEqual(Math.floor(expected) - 1);
    expect(strokes).toBeLessThanOrEqual(Math.ceil(expected));

    // The forepaws take turns.
    const paws = strokeEvents.map(m => m.type === 'stroke' && m.paw);
    expect(paws.every((paw, i) => (paw === 'FL' || paw === 'FR') && paw !== paws[i + 1])).toBe(true);

    const back = watch(course, state, tracker, { moveZ: -1, climb: true }, 1200, () => state.bear.mode === 'ice' || state.outcome !== null);
    expect(types(back)).toEqual(['climb', 'climbed']);
  });

  const fish: Fish = { id: 0, gap: 0, center: { x: 0, z: 3.8 }, heading: Math.PI / 2, span: 1.2, period: 4, offset: 2 };

  test('a fish announces itself, breaks the surface and falls back, at the water line', () => {
    const { course, state, tracker } = setUp([fish]);
    const found = watch(course, state, tracker, {}, 4 * 60);
    expect(types(found)).toEqual(['fish-cue', 'fish-out', 'fish-in']);
    for (const m of found) expect(m).toMatchObject({ fish: 0, position: { y: 0 } });
  });

  test('a snap that catches, and one that misses', () => {
    const { course, state, tracker } = setUp([fish]);
    // Put the bear in the air beside the leaping fish.
    state.tick = Math.round((2 + FISH.leapTime / 2) / DT);
    const at = fishPose(fish, state.tick * DT);
    Object.assign(state.bear, { mode: 'air', floe: -1, position: { x: at.x, y: at.y - BEAR.mouthUp, z: at.z - BEAR.mouthForward }, velocity: { x: 0, y: 0, z: 0 } });
    const hit = watch(course, state, tracker, { catch: true }, 1);
    expect(types(hit)).toContain('snap');
    expect(types(hit)).toContain('catch');
    expect(types(watch(course, state, tracker, {}, 30))).not.toContain('snap-missed');

    Object.assign(state.bear, { mode: 'air', floe: -1, position: { x: 20, y: 5, z: 20 }, velocity: { x: 0, y: 0, z: 0 }, catchTime: 0, catchCooldown: 0 });
    const miss = [...watch(course, state, tracker, { catch: true }, 1), ...watch(course, state, tracker, {}, 30)];
    expect(types(miss).filter((t) => t.startsWith('snap'))).toEqual(['snap', 'snap-missed']);
  });

  test('the landing is called safe once, and again after it was lost', () => {
    const { course, state, tracker } = setUp();
    standAt(course, state, 0, { x: 0, z: 2 });
    const calls: number[] = [];
    for (let i = 0; i < 66; i++) {
      watch(course, state, tracker, { charge: true }, 1);
      if (tracker.aim(previewJump(course, state, 0, Math.PI / 4)).length) calls.push(i);
    }
    expect(calls).toHaveLength(1);
    expect(tracker.aim(null)).toEqual([]);
    expect(tracker.aim(previewJump(course, state, 0, Math.PI / 4)).length).toBe(previewJump(course, state, 0, Math.PI / 4)!.verdict === 'safe' ? 1 : 0);
  });

  for (const [name, walk, loop] of [['walking', true, 26 / 24], ['running', false, 13 / 24]] as const)
    test(`${name}: every paw comes down once per loop of the factory clip, near the bear`, () => {
      const { course, state, tracker } = setUp();
      standAt(course, state, 0, { x: 0, z: -2 });
      const found = watch(course, state, tracker, { moveZ: 1, walk }, Math.round((loop * 3) / DT)), steps = found.filter((m) => m.type === 'step');
      const count = (paw: Paw) => steps.filter((s) => s.paw === paw).length;
      for (const paw of ['FL', 'FR', 'HL', 'HR'] as const) expect(Math.abs(count(paw) - 3)).toBeLessThanOrEqual(1);
      for (const s of steps) expect(s).toMatchObject({ floe: 0, running: !walk });
      expect(tracker.stride).toBeCloseTo(3, 0);
    });

  test('standing and charging leave no steps', () => {
    const { course, state, tracker } = setUp();
    expect(watch(course, state, tracker, {}, 60)).toEqual([]);
    expect(watch(course, state, tracker, { charge: true, moveZ: 1 }, 30).filter((m) => m.type === 'step')).toEqual([]);
  });

  test('watching does not change the run', () => {
    const { course, state, tracker } = setUp([fish]), plain = createGame(course);
    for (let i = 0; i < 400; i++) {
      const controls = { ...idleControls(), moveZ: 1, charge: i % 90 > 40, catch: i % 7 === 0 };
      stepGame(course, state, controls);
      stepGame(course, plain, controls);
      tracker.step(state);
    }
    expect(state).toEqual(plain);
  });
});

describe('floe-relative gait distance', () => {
  test('the moving floe does not advance the gait of a stationary bear', () => {
    const course = makeCourse([makeFloe(0, 0, 0, {
      driftX: { amplitude: 0.6, rate: 1.8, phase: 0 },
      turn: { amplitude: 0.3, rate: 1.2, phase: 0 },
    }), makeFloe(1, 0, 60)]);
    const state = createGame(course);
    standAt(course, state, 0, { x: 0, z: 0.8 });
    const tracker = new MomentTracker(course, state), start = { ...state.bear.position };
    const moments = watch(course, state, tracker, {}, 30);
    expect(Math.hypot(state.bear.position.x - start.x, state.bear.position.z - start.z)).toBeGreaterThan(0.1);
    expect(tracker.stride).toBe(0);
    expect(moments.filter(m => m.type === 'step')).toHaveLength(0);
    watch(course, state, tracker, { moveZ: 1, walk: true }, 30);
    expect(tracker.stride).toBeCloseTo(strideOver(BEAR.walkSpeed, 30 * DT), 8);
  });

  test('pushing into the ice boundary neither cycles the gait nor produces stationary footfalls', () => {
    const { course, state } = setUp();
    standAt(course, state, 0, { x: 2.394, z: 0 });
    const tracker = new MomentTracker(course, state);
    const moments = watch(course, state, tracker, { moveX: 1 }, 120);
    expect(state.bear.velocity.x).toBeCloseTo(BEAR.runSpeed);
    expect(state.bear.local.x).toBeCloseTo(2.394, 8);
    expect(tracker.stride).toBeCloseTo(0, 8);
    expect(moments.filter(m => m.type === 'step')).toHaveLength(0);
  });

  test('diagonal movement along an ice edge advances phase only by the actual travel', () => {
    const { course, state } = setUp();
    standAt(course, state, 0, { x: 2.394, z: 0 });
    const tracker = new MomentTracker(course, state), before = structuredClone(state.bear);
    watch(course, state, tracker, { moveX: 0.5, moveZ: 0.5 }, 1);
    const speed = Math.hypot(state.bear.velocity.x, state.bear.velocity.z);
    const distance = Math.hypot(state.bear.local.x - before.local.x, state.bear.local.z - before.local.z);
    expect(distance).toBeCloseTo(BEAR.runSpeed * 0.5 * DT, 8);
    expect(groundSpeed(before, state.bear)).toBeCloseTo(distance / DT, 8);
    expect(tracker.stride).toBeCloseTo(strideOver(distance / DT, DT), 8);
    expect(tracker.stride).toBeLessThan(strideOver(speed, DT));
  });

  test('teleports, platform changes and nonwalking states cannot create strides', () => {
    const { state } = setUp(), before = structuredClone(state.bear);
    const bear = { ...before, velocity: { x: 0, y: 0, z: BEAR.runSpeed }, local: { x: 0, z: 1 } };
    expect(groundStride(before, bear)).toBe(0);
    bear.local.z = BEAR.runSpeed * DT;
    expect(groundStride(before, bear)).toBeCloseTo(strideOver(BEAR.runSpeed, DT));
    expect(groundStride(before, { ...bear, floe: 1 })).toBe(0);
    expect(groundStride(before, { ...bear, mode: 'air' })).toBe(0);
    expect(groundStride(before, { ...bear, charge: 0.5 })).toBe(0);
    expect(groundStride(before, { ...bear, velocity: { x: 0, y: 0, z: 0 } })).toBe(0);
  });
});

test('sub-tick gait phase is aligned with actual travel across a loop boundary', () => {
  const speed = BEAR.runSpeed, advance = strideOver(speed, DT), end = 1 + advance / 2;
  expect(sampleGroundStride(end, speed, 0)).toBeCloseTo(1 - advance / 2, 10);
  expect(sampleGroundStride(end, speed, 0.5)).toBeCloseTo(1, 10);
  expect(sampleGroundStride(end, speed, 1)).toBeCloseTo(end, 10);
  expect(sampleGroundStride(end, speed, -1)).toBeCloseTo(end - advance, 10);
  expect(sampleGroundStride(end, speed, 2)).toBeCloseTo(end, 10);
  expect(sampleGroundStride(end, 0, 0.5)).toBe(end);
  expect(sampleGroundStride(0, speed, 0)).toBe(0);
});

test('partial obstruction chooses the actual slower gait for phase and footfall classification', () => {
  const { course, state } = setUp();
  standAt(course, state, 0, { x: 2.394, z: -0.5 });
  const tracker = new MomentTracker(course, state), before = structuredClone(state.bear);
  const steps = watch(course, state, tracker, { moveX: 0.8, moveZ: 0.2 }, 60).filter(m => m.type === 'step');
  expect(Math.hypot(state.bear.velocity.x, state.bear.velocity.z)).toBeGreaterThan((BEAR.walkSpeed + BEAR.runSpeed) / 2);
  expect(groundSpeed(before, { ...state.bear, local: { ...before.local, z: before.local.z + 0.37 * DT } })).toBeCloseTo(0.37);
  expect(tracker.stride).toBeCloseTo(strideOver(0.37, 1), 8);
  expect(steps.length).toBeGreaterThan(0);
  expect(steps.every(m => !m.running)).toBe(true);
});
