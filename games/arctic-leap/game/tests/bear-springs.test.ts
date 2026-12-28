import { Object3D, Quaternion } from 'three';
import { expect, test } from 'vitest';
import { Springs, swing } from '../src/rendering/bear-springs';

function setup(...names: string[]) {
  const model = new Object3D(), joints = Object.fromEntries(names.map((name) => { const o = new Object3D(); o.name = name; o.position.set(0, 0.4, 0); model.add(o); return [name, o]; }));
  const springs = new Springs(model);
  /** One picture; the model stands at `x`. */
  const frame = (x: number, seconds = 1 / 60) => { springs.release(); model.position.x = x; springs.apply(seconds); };
  return { model, joints: joints as Record<string, Object3D>, springs, frame };
}

test('a pushed spring swings past its rest and settles there', () => {
  let offset = 0, speed = 0, least = 0, most = 0;
  [offset, speed] = swing(0, 0, 1, 1 / 60, 3, 0.3);
  for (let i = 0; i < 300; i++) { [offset, speed] = swing(offset, speed, 0, 1 / 60, 3, 0.3); least = Math.min(least, offset); most = Math.max(most, offset); }
  expect(least).toBeLessThan(-0.01);
  expect(most).toBeGreaterThan(0.001);
  expect(Math.abs(offset) + Math.abs(speed)).toBeLessThan(1e-4);
});

test('no frame time or rate makes it grow', () => {
  for (const seconds of [1e-4, 1 / 240, 1 / 60, 1 / 10, 1, 30]) for (const rate of [0.5, 5, 60]) {
    let offset = 0.02, speed = 1;
    const energy = () => (2 * Math.PI * rate * offset) ** 2 + speed ** 2, before = energy();
    for (let i = 0; i < 200; i++) { [offset, speed] = swing(offset, speed, 0, seconds, rate, 0.3); expect(energy()).toBeLessThanOrEqual(before * 1.0001); }
  }
});

test('soft parts lag behind a start, stay within bounds and come back', () => {
  const { joints, frame } = setup('belly'), belly = joints.belly!;
  for (let i = 0; i < 5; i++) frame(0);
  expect(belly.position.x).toBe(0);
  let x = 0, furthest = 0;
  for (let i = 0; i < 30; i++) { frame(x += 5 / 60); furthest = Math.min(furthest, belly.position.x); }
  expect(furthest).toBeLessThan(-0.01);
  expect(furthest).toBeGreaterThanOrEqual(-0.0221);
  // Even movement does not hold it back.
  for (let i = 0; i < 240; i++) frame(x += 5 / 60);
  expect(belly.position.x).toBeCloseTo(0, 4);
});

test('parts with a length turn instead of moving', () => {
  const { joints, frame } = setup('tail', 'earL'), rest = new Quaternion();
  for (let i = 0; i < 5; i++) frame(0);
  for (let i = 1; i < 4; i++) frame(i * 0.05);
  for (const joint of Object.values(joints)) {
    expect(joint.position.x).toBe(0);
    expect(joint.quaternion.angleTo(rest)).toBeGreaterThan(0.02);
    expect(joint.quaternion.angleTo(rest)).toBeLessThan(0.4);
  }
});

test('the pose of the clips is given back before the next one, also while paused', () => {
  const { joints, frame, springs } = setup('belly'), belly = joints.belly!;
  for (let i = 0; i < 5; i++) frame(0);
  for (let i = 1; i < 5; i++) frame(i * 0.05);
  const held = belly.position.x;
  expect(held).not.toBe(0);
  for (let i = 0; i < 20; i++) frame(0.2, 0);
  expect(belly.position.x).toBeCloseTo(held, 9);
  springs.release();
  expect(belly.position.toArray()).toEqual([0, 0.4, 0]);
});

test('being put elsewhere, a stall and a new run do not swing anything', () => {
  for (const jump of ['far', 'late', 'new'] as const) {
    const { joints, frame, springs } = setup('belly');
    for (let i = 0; i < 5; i++) frame(0);
    if (jump === 'new') springs.reset();
    frame(jump === 'late' ? 0.5 : 20, jump === 'late' ? 0.25 : 1 / 60);
    for (let i = 0; i < 20; i++) frame(jump === 'late' ? 0.5 : 20);
    expect(joints.belly!.position.x).toBe(0);
  }
});

test('missing joints are skipped', () => {
  const { joints, frame } = setup('something');
  frame(0); frame(1); frame(2);
  expect(joints.something!.position.toArray()).toEqual([0, 0.4, 0]);
});

test('constant acceleration gives the same spring state across frame subdivisions', () => {
  for (const rate of [2.4, 5.5]) for (const damping of [0.3, 0.65, 1, 1.5]) {
    const initial: [number, number] = [0.007, -0.02], acceleration = 3.5, duration = 0.1;
    const one = swing(...initial, acceleration * duration, duration, rate, damping);
    for (const frames of [2, 6, 12, 24]) {
      let [offset, speed] = initial;
      const dt = duration / frames;
      for (let i = 0; i < frames; i++) [offset, speed] = swing(offset, speed, acceleration * dt, dt, rate, damping);
      expect(offset).toBeCloseTo(one[0], 10);
      expect(speed).toBeCloseTo(one[1], 10);
    }
  }
});

test('a late joint discontinuity clears every spring, including earlier joints', () => {
  const { model, joints, frame, springs } = setup('belly', 'tail');
  for (let i = 0; i < 5; i++) frame(0);
  for (let i = 1; i < 4; i++) frame(i * 0.05);
  expect(Math.abs(joints.belly!.position.x)).toBeGreaterThan(0.001);
  springs.release();
  joints.tail!.position.x = 20;
  springs.apply(1 / 60);
  expect(joints.belly!.position.x).toBe(0);
  expect(joints.tail!.quaternion.angleTo(new Quaternion())).toBe(0);
  // A paused or reset frame must not resurrect stale offsets.
  springs.release();
  springs.reset();
  springs.apply(0);
  expect(joints.belly!.position.x).toBe(0);
  expect(model.position.x).toBeCloseTo(0.15);
});

test('overdamped springs remain finite through long intervals and zero time is a no-op', () => {
  expect(swing(0.01, 0.3, 0, 0, 4, 1.5)).toEqual([0.01, 0.3]);
  for (const damping of [1, 1.00001, 2, 10]) {
    const [offset, speed] = swing(0.01, 0.3, 0, 30, 60, damping);
    expect(Number.isFinite(offset) && Number.isFinite(speed)).toBe(true);
    expect(Math.abs(offset) + Math.abs(speed)).toBeLessThan(1e-8);
  }
});
