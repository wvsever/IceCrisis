import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { CameraObstacles, CameraObstruction, clearFraction } from '../src/camera/obstruction';
import { floePose } from '../src/simulation/course';
import { makeCourse, makeFloe } from './helpers';

const box = (min: [number, number, number], max: [number, number, number]) => new Box3(new Vector3(...min), new Vector3(...max));
const hero = { x: 0, y: 0, z: 0 };
const source = () => {
  const c = new PerspectiveCamera(58, 16 / 9, 0.15, 1300);
  c.position.set(0, 2, -6);
  c.lookAt(0, 0.65, 1.8);
  return c;
};
const blocker = box([-1, 0, -4], [1, 4, -3]);
const snapshot = (c: PerspectiveCamera) => [...c.position.toArray(), ...c.quaternion.toArray(), c.fov, c.aspect];

test('finite slab test detects nearest entry, parallel miss, beyond-end and padding', () => {
  const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 10 };
  expect(clearFraction(a, b, box([-1, -1, 4], [1, 1, 5]), 0)).toBeCloseTo(0.4);
  expect(clearFraction(a, b, box([1, -1, 4], [2, 1, 5]), 0)).toBe(1);
  expect(clearFraction(a, b, box([1, -1, 4], [2, 1, 5]), 1)).toBeCloseTo(0.3);
  expect(clearFraction(a, b, box([-1, -1, 11], [1, 1, 12]), 0)).toBe(1);
  expect(clearFraction(a, b, new Box3(), 0)).toBe(1);
});

test('near iceberg retracts the view without mutating desired camera or projection', () => {
  const c = source(), before = snapshot(c), guard = new CameraObstruction();
  expect(guard.resolve(c, hero, [], 0)).toBe(c);
  const clipped = guard.resolve(c, hero, [blocker], 1 / 60);
  // Derive clearance independently from the actual projection's near-plane corner,
  // not a rounded world-space coordinate specific to this viewport.
  const nearCorner = new Vector3(1, 1, -1).applyMatrix4(c.projectionMatrixInverse);
  expect(blocker.distanceToPoint(clipped.position)).toBeGreaterThan(nearCorner.length() + 0.06);
  expect(clipped.position.z).toBeLessThan(-1);
  expect(snapshot(c)).toEqual(before);
  expect(clipped.projectionMatrix.elements).toEqual(c.projectionMatrix.elements);
  expect(clipped.position.toArray().every(Number.isFinite)).toBe(true);
});

test('closer blocker wins irrespective of obstacle ordering', () => {
  const c = source(), close = box([-1, 0, -2], [1, 4, -1]);
  const a = new CameraObstruction(), b = new CameraObstruction();
  expect(snapshot(a.resolve(c, hero, [blocker, close], 1 / 60)))
    .toEqual(snapshot(b.resolve(c, hero, [close, blocker], 1 / 60)));
});

test('recovery extends gradually, freezes on pause, snaps on restart and retracts immediately', () => {
  const guard = new CameraObstruction(), c = source();
  const near = guard.resolve(c, hero, [blocker], 1 / 60).position.z;
  for (let i = 0; i < 10; i++) expect(guard.resolve(c, hero, [], 0).position.z).toBe(near);
  const extended = guard.resolve(c, hero, [], 1 / 60).position.z;
  expect(extended).toBeLessThan(near);
  expect(extended).toBeGreaterThan(c.position.z);
  expect(guard.resolve(c, hero, [blocker], 1 / 60).position.z).toBeCloseTo(near);
  guard.reset();
  expect(guard.resolve(c, hero, [], 0)).toBe(c);
});

test('moving and rotated floes update from the exact supplied pose without changing the course', () => {
  const f = makeFloe(0, 3, 5, { heading: Math.PI / 2, driftX: { amplitude: 2, rate: 1, phase: 0 } });
  const course = makeCourse([f]), before = JSON.stringify(course);
  const guard = new CameraObstacles(course, [blocker]);
  guard.update([floePose(f, 0)]);
  const initial = guard.boxes[0]!.clone();
  guard.update([floePose(f, Math.PI / 2)]);
  expect(guard.boxes[0]!.min.x - initial.min.x).toBeCloseTo(2);
  expect(guard.boxes[0]!.max.z).toBeCloseTo(initial.max.z);
  expect(guard.boxes[1]!.equals(blocker)).toBe(true);
  expect(JSON.stringify(course)).toBe(before);
});

test('enclosing proxy uses an elevated finite fallback rather than a camera inside the box', () => {
  const guard = new CameraObstruction(), c = source();
  const enclosing = box([-2, -1, -8], [2, 3, 2]);
  const view = guard.resolve(c, hero, [enclosing], 0);
  expect(view.position.y).toBeGreaterThan(3);
  expect(enclosing.containsPoint(view.position)).toBe(false);
  expect(snapshot(view).every(Number.isFinite)).toBe(true);
});

test('wide viewport increases near-plane clearance and avoids water during recovery', () => {
  const narrow = source(), wide = source();
  wide.aspect = 4;
  wide.updateProjectionMatrix();
  const a = new CameraObstruction(), b = new CameraObstruction();
  expect(b.resolve(wide, hero, [blocker], 1 / 60).position.z)
    .toBeGreaterThan(a.resolve(narrow, hero, [blocker], 1 / 60).position.z);
  narrow.position.y = -1;
  const swim = a.resolve(narrow, { x: 0, y: -0.5, z: 0 }, [], 0.1);
  expect(swim.position.y).toBeGreaterThan(0.3);
});

test('paused resize retracts if required but never resumes extension', () => {
  const guard = new CameraObstruction(), c = source();
  const original = guard.resolve(c, hero, [blocker], 1 / 60).position.z;
  c.aspect = 4;
  c.updateProjectionMatrix();
  const closer = guard.resolve(c, hero, [blocker], 0).position.z;
  expect(closer).toBeGreaterThan(original);
  c.aspect = 16 / 9;
  c.updateProjectionMatrix();
  expect(guard.resolve(c, hero, [], 0).position.z).toBe(closer);
});

test('near-full retraction stays fixed on a zero-time frame', () => {
  const c = source(), guard = new CameraObstruction();
  // Place the front face just inside the full camera clearance envelope.
  const nearCorner = new Vector3(1, 1, -1).applyMatrix4(c.projectionMatrixInverse);
  const front = c.position.z - nearCorner.length() - 0.06 + 0.001;
  const distant = box([-1, 0, front - 1], [1, 4, front]);
  const before = guard.resolve(c, hero, [distant], 0).position.z;
  expect(before).toBeGreaterThan(c.position.z);
  expect(guard.resolve(c, hero, [], 0).position.z).toBe(before);
});
