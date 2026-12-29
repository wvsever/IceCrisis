import { PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { CameraEvidence, measureCamera, screenPoint } from '../src/camera/evidence';

const camera = () => {
  const view = new PerspectiveCamera(58, 16 / 9, 0.15, 100);
  view.position.set(0, 0, 0);
  view.lookAt(0, 0, -1);
  return view;
};

test('projection distinguishes in-frustum, side, near/far and behind-camera points', () => {
  const view = camera();
  expect(screenPoint(view, { x: 0, y: 0, z: -5 }).inFrustum).toBe(true);
  expect(screenPoint(view, { x: 50, y: 0, z: -5 }).inFrustum).toBe(false);
  expect(screenPoint(view, { x: 0, y: 0, z: -0.01 }).inFrustum).toBe(false);
  expect(screenPoint(view, { x: 0, y: 0, z: -101 }).inFrustum).toBe(false);
  expect(screenPoint(view, { x: 0, y: 0, z: 1 })).toEqual({ ndc: null, inFrustum: false, depth: -1 });
  expect(screenPoint(view, { x: 0, y: 0, z: 0 }).ndc).toBeNull();
});

test('measure final camera, not desired camera, without changing either pose', () => {
  const desired = camera(), resolved = camera();
  resolved.position.x = 2;
  resolved.lookAt(2, 0, -1);
  const bear = { x: 0, y: 0, z: -1 };
  const before = desired.position.toArray();
  const measured = measureCamera(4, 'air', desired, resolved, bear, null);
  expect(screenPoint(desired, bear).inFrustum).toBe(true);
  expect(measured.bear.inFrustum).toBe(false);
  expect(measured.correctionMetres).toBe(2);
  expect(measured.correctionRadians).toBeCloseTo(0);
  expect(measured.landing).toBeNull();
  expect(desired.position.toArray()).toEqual(before);
  expect(resolved.position.toArray()).toEqual([2, 0, 0]);
});

test('bounded mode counters distinguish absent landing, correction and frame steps; reset isolates sessions', () => {
  const tracker = new CameraEvidence(), desired = camera(), resolved = camera();
  const bear = new Vector3(0, 0, -4);
  tracker.record(measureCamera(1, 'ice', desired, resolved, bear, null));
  resolved.position.x = 1;
  tracker.record(measureCamera(2, 'air', desired, resolved, bear, bear));
  resolved.rotateY(0.2);
  tracker.record(measureCamera(3, 'air', desired, resolved, bear, null));
  const report = tracker.snapshot();
  expect(report.byMode.ice.frames).toBe(1);
  expect(report.byMode.air).toMatchObject({ frames: 2, landingSamples: 1, landingInFrustum: 1, correctedFrames: 2, maxCorrectionMetres: 1, maxStepMetres: 1 });
  expect(report.byMode.air.maxStepRadians).toBeCloseTo(0.2);
  report.byMode.air.frames = 99;
  expect(tracker.snapshot().byMode.air.frames).toBe(2);
  tracker.reset();
  expect(tracker.snapshot().latest).toBeNull();
  expect(tracker.snapshot().byMode.air.frames).toBe(0);
});
