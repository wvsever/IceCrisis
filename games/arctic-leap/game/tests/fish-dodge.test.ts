import { expect, test } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { BearBody, type Limb } from '../../../../arctic-engine/creatures/body.ts';
import { FishDodge, gulp, GULP, leapHeight, lowered, MOST } from '../src/rendering/fish-dodge';
import { DT, FISH } from '../src/simulation/constants';
import { fishPose, type Fish } from '../src/simulation/course';

const fish: Fish = { id: 0, gap: 0, center: { x: 0, z: 0 }, heading: Math.PI / 2, span: 2, period: 8, offset: 0 };
const still = { x: 0, y: 0, z: 0 };
const bear = (x: number, y: number, z: number): Limb[] => [{ a: new Vector3(x, y, z - 0.3), b: new Vector3(x, y, z + 0.4), radius: 0.2 }];
const away = (p: Vector3, { a, b, radius }: Limb) => {
  const line = new Vector3().subVectors(b, a), u = Math.min(1, Math.max(0, new Vector3().subVectors(p, a).dot(line) / line.lengthSq()));
  return p.distanceTo(new Vector3().copy(a).addScaledVector(line, u)) - radius;
};
/** The whole leap past a bear that stands in the way. */
function leap(limbs: Limb[]) {
  const dodge = new FishDodge(), steps: { free: number; plain: number; offset: Vector3 }[] = [];
  for (let t = 0; t < FISH.leapTime; t += DT) {
    const p = fishPose(fish, t), at = new Vector3(p.x, p.y, p.z), offset = dodge.update(fish, t, limbs, still, false, DT).clone();
    steps.push({ plain: Math.min(...limbs.map((l) => away(at, l))), free: Math.min(...limbs.map((l) => away(at.clone().add(offset), l))), offset });
  }
  return steps;
}

test('a fish whose path runs through the bear is drawn around it, without a jolt', () => {
  for (const limbs of [bear(0, 1.4, 0), bear(0.3, 1.2, 0.1), bear(-0.4, 1, -0.2), bear(0, 1.6, 0.45)]) {
    const steps = leap(limbs);
    expect(Math.min(...steps.map((s) => s.plain))).toBeLessThan(0);
    expect(Math.min(...steps.map((s) => s.free))).toBeGreaterThan(0.04);
    steps.forEach((s, i) => { if (i) expect(s.offset.distanceTo(steps[i - 1]!.offset)).toBeLessThan(0.06); });
    expect(Math.max(...steps.map((s) => s.offset.length()))).toBeLessThanOrEqual(MOST);
  }
});

test('a fish that misses the bear keeps exactly to its path', () => {
  for (const limbs of [bear(0, 0.4, 0), bear(0, 1.4, 1.2), bear(30, 1.4, 0)]) for (const s of leap(limbs)) expect(s.offset.length()).toBe(0);
});

test('after the bear is gone the fish returns to its path', () => {
  const dodge = new FishDodge();
  for (let t = 0; t < 0.6; t += DT) dodge.update(fish, t, bear(0, 1.4, 0), still, false, DT);
  expect(dodge.offset.length()).toBeGreaterThan(0.05);
  for (let t = 0.6; t < 2.6; t += DT) dodge.update(fish, t, bear(30, 1.4, 0), still, false, DT);
  expect(dodge.offset.length()).toBe(0);
});

test('a paused picture does not move the fish', () => {
  const dodge = new FishDodge(), limbs = bear(0, 1.4, 0);
  for (let t = 0; t < 0.5; t += DT) dodge.update(fish, t, limbs, still, false, DT);
  const before = dodge.offset.clone();
  for (let i = 0; i < 5; i++) dodge.update(fish, 0.5 - DT, limbs, still, false, 0);
  expect(dodge.offset.distanceTo(before)).toBeLessThan(0.02);
});

test('a caught fish goes from where it was, in front of the bear, into the mouth', () => {
  const from = { x: 0.1, y: -0.4, z: -0.3 }, mouth = { x: 0, y: 0.6, z: 0.6 }, at = new Vector3(), before = new Vector3(from.x, from.y, from.z);
  gulp(from, mouth, 0, 0, at);
  expect(at.distanceTo(before)).toBeCloseTo(0);
  for (let s = DT; s < GULP; s += DT) { gulp(from, mouth, 0, s, at); expect(at.distanceTo(before)).toBeLessThan(0.3); before.copy(at); }
  gulp(from, mouth, 0, GULP / 2, at);
  // Half way it is well ahead of the straight line, which runs through the chest.
  expect(at.z).toBeGreaterThan(0.35);
  gulp(from, mouth, 0, GULP + 1, at);
  expect(at.distanceTo(new Vector3(mouth.x, mouth.y, mouth.z))).toBeCloseTo(0);
});

test('the body follows the joints of the bear, and temporary shapes have one too', () => {
  const plain = new Object3D();
  plain.position.set(3, 1, 2);
  plain.updateMatrixWorld(true);
  const body = new BearBody(plain);
  body.update();
  expect(body.limbs).toHaveLength(1);
  expect(body.limbs[0]!.a.x).toBeCloseTo(3);
  const model = new Object3D(), pelvis = new Object3D(), chest = new Object3D();
  pelvis.name = 'pelvis'; chest.name = 'chest'; chest.position.set(0, 0.5, 0.3);
  model.add(pelvis, chest);
  model.updateMatrixWorld(true);
  const jointed = new BearBody(model);
  jointed.update();
  expect(jointed.limbs).toHaveLength(1);
  expect(jointed.limbs[0]!.b.z).toBeCloseTo(0.3);
});

test('behind the bear a fish leaps low, never changes during a leap, and has its true path back when the bear jumps', () => {
  expect(leapHeight(1, true, false, false, DT)).toBeLessThan(0.5);
  expect(leapHeight(1, true, true, false, DT)).toBe(1);
  expect(leapHeight(1, false, false, false, DT)).toBe(1);
  let height = leapHeight(1, true, false, false, DT);
  for (let t = 0; t < 0.25; t += DT) { const next = leapHeight(height, true, true, true, DT); expect(next - height).toBeLessThan(0.08); height = next; }
  expect(height).toBe(1);
  // Through the surface nothing jumps, and the moment stays the same.
  expect(lowered(0, 0.35)).toBe(0);
  expect(lowered(-0.2, 0.35)).toBe(-0.2);
});
