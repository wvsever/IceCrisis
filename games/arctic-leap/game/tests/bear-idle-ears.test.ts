import { Object3D, Quaternion } from 'three';
import { expect, test } from 'vitest';
import { earFlick, IdleEars } from '../src/rendering/bear-idle-ears';

function fixture() {
  const model = new Object3D(), left = new Object3D(), right = new Object3D(), jaw = new Object3D();
  left.name = 'earL'; right.name = 'ear.R'; jaw.name = 'jaw';
  model.add(left, right, jaw);
  const ears = new IdleEars(model), neutral = new Quaternion();
  const frame = (calm: boolean, dt: number) => {
    ears.release();
    ears.apply(calm, dt);
    return [left.quaternion.angleTo(neutral), right.quaternion.angleTo(neutral)];
  };
  return { ears, frame, jaw, left, right, neutral };
}

test('ear adjustments are sparse, bounded, asymmetric and repeatable', () => {
  let active = 0, asymmetric = 0;
  for (let i = 0; i < 1800; i++) {
    const time = i / 60, left = earFlick(time, 0), right = earFlick(time, 1);
    expect(left).toBe(earFlick(time, 0));
    expect(Math.max(left, right)).toBeLessThanOrEqual(0.1);
    if (left > 0 || right > 0) active++;
    if (Math.abs(left - right) > 0.02) asymmetric++;
  }
  expect(active).toBeGreaterThan(50);
  expect(active).toBeLessThan(450);
  expect(asymmetric).toBeGreaterThan(20);
});

test('idle poses have no cumulative drift and use simulation elapsed time', () => {
  const a = fixture(), b = fixture();
  for (let i = 0; i < 600; i++) {
    const pose = a.frame(true, 1 / 60);
    b.frame(true, 1 / 120);
    const other = b.frame(true, 1 / 120);
    expect(pose[0]).toBeCloseTo(other[0]!, 7);
    expect(pose[1]).toBeCloseTo(other[1]!, 7);
    expect(a.jaw.quaternion.equals(a.neutral)).toBe(true);
    expect(Math.max(...pose)).toBeLessThanOrEqual(0.100001);
  }
  a.ears.release();
  expect(a.left.quaternion.equals(a.neutral)).toBe(true);
  expect(a.right.quaternion.equals(a.neutral)).toBe(true);
});

test('aiming, locomotion and water transitions suppress idle motion; reset is repeatable', () => {
  const a = fixture();
  for (let i = 0; i < 300; i++) a.frame(true, 1 / 60);
  for (let i = 0; i < 60; i++) {
    const pose = a.frame(false, 1 / 60);
    if (i > 6) expect(Math.max(...pose)).toBe(0);
  }
  a.ears.reset();
  const b = fixture();
  for (let i = 0; i < 300; i++) expect(a.frame(true, 1 / 60)).toEqual(b.frame(true, 1 / 60));
});

test('an absent ear rig safely does nothing', () => {
  const ears = new IdleEars(new Object3D());
  ears.apply(true, 1);
  ears.release();
  ears.reset();
});
