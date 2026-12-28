import { Matrix4, PerspectiveCamera } from 'three';
import { expect, test } from 'vitest';
import { profileBrash, selectBrashCandidate, type BrashView } from '../src/rendering/brash-profile';
import { brashRouteViews } from '../src/rendering/brash-route-views';
import { SpatialBrash } from '../src/rendering/brash-spatial';
import { decorate, type IcePiece } from '../src/world/decoration';
import { DEFAULT_SEED, generateCourse } from '../src/world/generate';

const piece = (x: number, z = -12): IcePiece => ({
  x, z, shape: 0, phase: 0, size: 0.4, height: 0.1, yaw: 0.2,
  tilt: 0.1, tiltTowards: 1, sway: 0.3, rate: 0.2, tone: 0.5,
});

function cameraView(): BrashView {
  const camera = new PerspectiveCamera(60, 1, 0.1, 200);
  camera.updateMatrixWorld(true);
  return { label: 'forward', projection: new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), coordinateSystem: camera.coordinateSystem };
}

test('spatial profile matches actual batch bounds and chooses a strict budgeted improvement', () => {
  const pieces = [piece(-100), piece(0), piece(100)], view = cameraView();
  const candidates = profileBrash(pieces, [view], [32, 16, 16]);
  expect(candidates.map(c => c.cellSize)).toEqual([null, 16, 32]);
  const baseline = candidates[0]!, spatial = new SpatialBrash(pieces, 16);
  try {
    expect(candidates[1]!.views[0]!.visible).toEqual(spatial.visibility(view.projection, view.coordinateSystem));
    expect(baseline.total.instances).toBe(3);
    expect(candidates[1]!.total.instances).toBe(1);
    expect(selectBrashCandidate(candidates, { maxVisibleDraws: 1, maxResidentBatches: 3 })?.total.instances).toBe(1);
    expect(selectBrashCandidate(candidates, { maxVisibleDraws: 1, maxResidentBatches: 1 })?.cellSize).toBeNull();
    expect(selectBrashCandidate(candidates, { maxVisibleDraws: 0, maxResidentBatches: 3 })).toBeNull();
  } finally { spatial.dispose(); }
});

test('course-camera profile covers every floe in both clip-space conventions without altering scenery', { timeout: 60_000 }, () => {
  const course = generateCourse(DEFAULT_SEED), original = JSON.stringify(course), plan = decorate(course);
  const views = brashRouteViews(course), gpuViews = brashRouteViews(course, 640, 360, true);
  expect(views).toHaveLength(course.floes.length * 4);
  expect(gpuViews.map(v => v.label)).toEqual(views.map(v => v.label));
  for (const fraction of [0.35, 0.65, 1]) {
    const pieces = plan.ice.slice(0, Math.round(plan.ice.length * fraction));
    const candidates = profileBrash(pieces, views, [8, 16, 24, 32, 48]);
    const gpu = profileBrash(pieces, gpuViews, [8, 16, 24, 32, 48]);
    // The two depth conventions describe the same physical camera volume.
    expect(gpu).toEqual(candidates);
    expect(candidates).toEqual(profileBrash(pieces, views, [48, 32, 24, 16, 8]));
    for (const c of candidates) {
      expect(c.residentInstances).toBe(pieces.length);
      expect(c.views).toHaveLength(views.length);
      expect(c.views.every(v => v.visible.instances <= pieces.length)).toBe(true);
    }
    const selected = selectBrashCandidate(candidates, { maxVisibleDraws: 16, maxResidentBatches: 64 });
    expect(selected).not.toBeNull();
    expect(selected!.total.triangles).toBeLessThanOrEqual(candidates[0]!.total.triangles);
    // Diagnostic output, not measured GPU timings or an approved runtime setting.
    console.log('GPU-08 brash candidate profile', JSON.stringify({ seed: course.seed, fraction, selected: selected!.cellSize,
      candidates: candidates.map(({ cellSize, residentBatches, total, peakDraws, peakTriangles }) => ({ cellSize, residentBatches, total, peakDraws, peakTriangles })) }));
  }
  expect(JSON.stringify(course)).toBe(original);
  expect(decorate(course)).toEqual(plan);
});

test('empty inputs and invalid profiling contracts are explicit', () => {
  const view = cameraView();
  const results = profileBrash([], [view], [16]);
  expect(results.every(c => c.total.triangles === 0)).toBe(true);
  expect(selectBrashCandidate(results, { maxVisibleDraws: 0, maxResidentBatches: 0 })?.cellSize).toBeNull();
  expect(() => profileBrash([], [], [16])).toThrow(RangeError);
  expect(() => profileBrash([], [view, view], [16])).toThrow(RangeError);
  expect(() => profileBrash([], [view], [0])).toThrow(RangeError);
  expect(() => selectBrashCandidate([], { maxVisibleDraws: 1, maxResidentBatches: 1 })).toThrow(RangeError);
});
