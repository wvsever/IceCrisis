import { Bone, Object3D, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { RecoveryBreathing } from '../src/rendering/bear-recovery-breathing';
import { Shake } from '../src/rendering/bear-shake';
import { BEAR } from '../src/simulation/constants';
import { createGame } from '../src/simulation/simulation';
import { defaultCourse } from './helpers';

function fixture() {
  const model = new Object3D(), belly = new Bone(), paw = new Bone(), jaw = new Bone();
  belly.name = 'belly'; paw.name = 'paw.L'; jaw.name = 'jaw';
  model.add(belly, paw, jaw);
  belly.scale.set(1.1, 0.95, 1.2);
  paw.position.set(0.1, 0, 0.2); jaw.position.set(0, 0.5, 0.4);
  const rest = belly.scale.clone(), breathing = new RecoveryBreathing(model);
  const frame = (speed = 0, dt = 1 / 60, mode: 'ice' | 'swim' | 'climb' | 'air' = 'ice', charge = -1, quiet = true) => {
    breathing.release();
    breathing.apply({ mode, charge }, speed, dt, quiet);
    return belly.scale.y / rest.y - 1;
  };
  return { model, belly, paw, jaw, rest, breathing, frame };
}

test('rest breathing remains authored and recovery is bounded and decays', () => {
  const f = fixture();
  for (let i = 0; i < 180; i++) expect(f.frame()).toBe(0);
  for (let i = 0; i < 180; i++) expect(f.frame(BEAR.runSpeed)).toBe(0);
  let peak = 0;
  for (let i = 0; i < 180; i++) peak = Math.max(peak, f.frame());
  expect(peak).toBeGreaterThan(0.012);
  expect(peak).toBeLessThanOrEqual(0.028001);
  for (let i = 0; i < 2400; i++) f.frame();
  for (let i = 0; i < 180; i++) expect(f.frame()).toBeLessThan(0.00002);
  f.breathing.release();
  expect(f.belly.scale.equals(f.rest)).toBe(true);
});

test('same elapsed time and constant inputs produce the same respiratory scale', () => {
  const a = fixture(), b = fixture();
  for (let i = 0; i < 180; i++) {
    a.frame(BEAR.runSpeed); b.frame(BEAR.runSpeed, 1 / 120); b.frame(BEAR.runSpeed, 1 / 120);
  }
  for (let i = 0; i < 360; i++) {
    const x = a.frame(); b.frame(0, 1 / 120); const y = b.frame(0, 1 / 120);
    expect(x).toBeCloseTo(y, 10);
  }
});

test('charge, water, flight and shake take precedence; no changes to paws or jaw', () => {
  const f = fixture(), paw = f.paw.getWorldPosition(new Vector3()), jaw = f.jaw.getWorldPosition(new Vector3());
  for (let i = 0; i < 120; i++) f.frame(BEAR.swimSpeed, 1 / 60, 'swim');
  let peak = 0;
  for (let i = 0; i < 120; i++) peak = Math.max(peak, f.frame());
  expect(peak).toBeGreaterThan(0.005);
  expect(f.frame(0, 1 / 60, 'ice', 0.2)).toBe(0);
  expect(f.frame(0, 1 / 60, 'air')).toBe(0);
  expect(f.frame(0, 1 / 60, 'climb')).toBe(0);
  expect(f.frame(0, 1 / 60, 'ice', -1, false)).toBe(0);
  expect(f.paw.getWorldPosition(new Vector3()).equals(paw)).toBe(true);
  expect(f.jaw.getWorldPosition(new Vector3()).equals(jaw)).toBe(true);
  expect(f.model.position.length()).toBe(0);
});

test('paused poses do not accumulate; restart and long gaps clear recovery', () => {
  const f = fixture();
  for (let i = 0; i < 180; i++) f.frame(BEAR.runSpeed);
  for (let i = 0; i < 60; i++) f.frame();
  const pose = f.frame(0, 0);
  for (let i = 0; i < 120; i++) expect(f.frame(0, 0)).toBeCloseTo(pose, 12);
  expect(f.frame(0, 0.3)).toBe(0);
  for (let i = 0; i < 60; i++) f.frame(BEAR.runSpeed);
  f.breathing.reset();
  expect(f.frame()).toBe(0);
});

test('only an isolated belly bone is eligible', () => {
  for (const nonLeaf of [false, true]) {
    const model = new Object3D(), belly = nonLeaf ? new Bone() : new Object3D();
    belly.name = 'belly'; model.add(belly);
    if (nonLeaf) belly.add(new Bone());
    const breathing = new RecoveryBreathing(model);
    for (let i = 0; i < 360; i++) {
      breathing.release();
      breathing.apply({ mode: 'ice', charge: -1 }, i < 180 ? BEAR.runSpeed : 0, 1 / 60, true);
    }
    expect(belly.scale.toArray()).toEqual([1, 1, 1]);
  }
});

test('existing scene shake layer runs and restores recovery breathing', () => {
  const { model, belly, rest } = fixture(), shake = new Shake(model), bear = createGame(defaultCourse()).bear;
  const before = structuredClone(bear);
  let peak = 0;
  for (let i = 0; i < 360; i++) {
    shake.release();
    shake.apply(bear, i < 180 ? BEAR.runSpeed : 0, 1 / 60);
    peak = Math.max(peak, belly.scale.y / rest.y - 1);
  }
  expect(peak).toBeGreaterThan(0.012);
  expect(bear).toEqual(before);
  shake.release();
  expect(belly.scale.equals(rest)).toBe(true);
});
