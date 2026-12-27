import { describe, expect, test } from 'vitest';
import { DT, JUMP, TICK_RATE } from '../src/simulation/constants';
import { floePose, floeVelocityAt, toWorld } from '../src/simulation/course';
import { createRandom } from '../src/simulation/math';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { idleControls, previewJump, stepGame } from '../src/simulation/simulation';
import { defaultCourse, makeCourse, makeFloe, newGame, run, standAt } from './helpers';

/** Documented tolerance (README): the landing is within 1 mm of the preview shown at the moment of release. */
const TOLERANCE = 0.001;

describe('jumping', () => {
  test('500 jumps between moving floes land where the preview said', () => {
    const course = defaultCourse(), random = createRandom(7);
    let landed = 0, missed = 0, worst = 0;
    for (let n = 0; n < 500; n++) {
      const state = newGame(course), from = Math.floor(random() * 9), floe = course.floes[from]!;
      state.tick = Math.floor(random() * 100 * TICK_RATE);
      const pose = floePose(floe, state.tick * DT);
      standAt(course, state, from, toWorld(pose, (random() - 0.5) * 3, (random() - 0.5) * 3));
      const goal = course.floes[from + 1]!.anchor, p = state.bear.position;
      const aim = { aimYaw: Math.atan2(goal.x - p.x, goal.z - p.z) + (random() - 0.5) * 0.8,
        aimPitch: JUMP.minAngle + random() * (JUMP.maxAngle - JUMP.minAngle) };
      run(course, state, { ...aim, charge: true }, 1 + Math.floor(random() * 60));
      const preview = previewJump(course, state, aim.aimYaw, aim.aimPitch)!;
      const events = run(course, state, aim, 200, () => state.events.some((e) => e.type === 'land' || e.type === 'splash'));
      const land = events.find((e) => e.type === 'land');
      expect(land ? land.floe : -1).toBe(preview.floe);
      if (land && land.type === 'land') {
        landed++;
        expect(land.inset).toBeCloseTo(preview.inset, 9);
      } else missed++;
      worst = Math.max(worst, Math.hypot(state.bear.position.x - preview.end.x, state.bear.position.z - preview.end.z));
    }
    expect(worst).toBeLessThan(TOLERANCE);
    expect(landed).toBeGreaterThan(100);
    expect(missed).toBeGreaterThan(20);
  });

  test('take-off keeps the motion of a drifting, turning floe', () => {
    const floe = makeFloe(0, 0, 0, { driftX: { amplitude: 1, rate: 0.5, phase: 0 }, turn: { amplitude: 0.5, rate: 0.7, phase: 0.3 } });
    const course = makeCourse([floe, makeFloe(1, 0, 60)]), state = newGame(course);
    standAt(course, state, 0, { x: 1, z: 0.5 });
    // The analytic ice velocity matches how the carried bear actually moves.
    const before = { ...state.bear.position }, v = floeVelocityAt(floe, DT / 2, before.x, before.z);
    run(course, state, {}, 1);
    expect((state.bear.position.x - before.x) / DT).toBeCloseTo(v.x, 2);
    expect((state.bear.position.z - before.z) / DT).toBeCloseTo(v.z, 2);
    run(course, state, { charge: true }, 5);
    const ice = floeVelocityAt(floe, state.tick * DT, state.bear.position.x, state.bear.position.z);
    stepGame(course, state, idleControls());
    expect(state.bear.mode).toBe('air');
    expect(state.bear.velocity.x).toBeCloseTo(ice.x, 9);
  });

  test('landings on the very edge are kept, beyond the forgiveness they are not', () => {
    const far = FLOE_SHAPES['ice-floe-a'].outline, near = Math.min(...far.map((p) => p.z));
    for (const [shift, kept] of [[0.2, true], [0.3, false]] as const) {
      const probe = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]), state = newGame(probe);
      standAt(probe, state, 0, { x: 0.4, z: 2.2 });
      run(probe, state, { charge: true }, Math.ceil(JUMP.chargeTime * TICK_RATE));
      // Place the target so that the touchdown falls `shift` metres short of its edge.
      const speed = JUMP.maxSpeed * Math.SQRT1_2, touchdown = state.bear.position.z + speed * (2 * speed) / 9.81;
      const course = makeCourse([probe.floes[0]!, makeFloe(1, 0, touchdown - near + shift), makeFloe(2, 40, 0)]);
      const preview = previewJump(course, state, 0, Math.PI / 4)!;
      expect(preview.verdict).toBe(kept ? 'uncertain' : 'water');
      run(course, state, {}, 120, () => state.events.some((e) => e.type === 'land' || e.type === 'splash'));
      expect(state.bear.mode).toBe(kept ? 'ice' : 'swim');
      if (kept) {
        run(course, state, {}, 30);
        expect(edgeInfo(FLOE_SHAPES['ice-floe-a'].outline, state.bear.local.x, state.bear.local.z).inset).toBeGreaterThan(-1e-9);
      }
    }
  });

  test('a cancelled charge does not launch, and needs a fresh press', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]), state = newGame(course);
    run(course, state, { charge: true }, 20);
    run(course, state, { charge: true, cancel: true }, 1);
    run(course, state, { charge: true }, 20);
    expect(state.bear.charge).toBe(-1);
    run(course, state, {}, 5);
    expect(state.bear.mode).toBe('ice');
    run(course, state, { charge: true }, 5);
    expect(state.bear.charge).toBeGreaterThan(0);
  });

  test('walking cannot leave the ice', () => {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 60)]), state = newGame(course);
    for (const [moveX, moveZ] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]] as const) {
      run(course, state, { moveX, moveZ }, 300);
      expect(state.bear.mode).toBe('ice');
      expect(edgeInfo(FLOE_SHAPES['ice-floe-a'].outline, state.bear.local.x, state.bear.local.z).inset).toBeGreaterThan(-0.01);
    }
  });
});
