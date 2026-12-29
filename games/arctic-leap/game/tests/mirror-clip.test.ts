import { PerspectiveCamera, Plane, Vector3, WebGPUCoordinateSystem } from 'three';
import { expect, test } from 'vitest';
import { clipAt } from '../src/rendering/mirror-clip';

/** A mirror camera as the ocean sets it up: below the water, looking up at the picture. */
function mirror(height = 3, pitch = -0.3) {
  const camera = new PerspectiveCamera(58, 16 / 9, 0.1, 1200);
  camera.position.set(4, -height, 7);
  camera.up.set(0, -1, 0);
  camera.lookAt(4 + 2, -height - Math.tan(pitch) * 10, 17);
  camera.updateMatrixWorld();
  return camera;
}
const water = new Plane(new Vector3(0, 1, 0), -0.01);

test('cuts exactly at the plane and leaves every point where it was in the picture', () => {
  for (const [height, pitch] of [[3, -0.3], [0.6, -0.05], [8, -0.9]] as const) {
    const plain = mirror(height, pitch), cut = mirror(height, pitch);
    expect(clipAt(cut, water)).toBe(true);
    let above = 0, below = 0;
    for (let i = 0; i < 4000; i++) {
      const point = new Vector3(4 + ((i * 7.31) % 80) - 40, ((i * 0.173) % 8) - 2, 7 + ((i * 3.77) % 90));
      const a = point.clone().project(plain), b = point.clone().project(cut);
      if (Math.abs(a.x) > 1 || Math.abs(a.y) > 1 || a.z < -1 || a.z > 1 || Math.abs(point.y - 0.01) < 1e-3) continue;
      expect(b.x).toBeCloseTo(a.x, 9);
      expect(b.y).toBeCloseTo(a.y, 9);
      // In front of the near plane is what gets cut off; nothing above the water may be lost at the far end either.
      if (point.y > 0.01) { above++; expect(b.z).toBeGreaterThan(-1); expect(b.z).toBeLessThanOrEqual(1); } else { below++; expect(b.z).toBeLessThan(-1); }
    }
    expect(above).toBeGreaterThan(20);
    expect(below).toBeGreaterThan(20);
  }
});

test('nearer things stay in front of things further away', () => {
  const camera = mirror();
  clipAt(camera, water);
  const from = camera.position, ray = new Vector3(0.1, 0.35, 1).normalize();
  let last = -Infinity;
  for (let reach = 10; reach < 400; reach *= 1.1) {
    const { z } = from.clone().addScaledVector(ray, reach).project(camera);
    expect(z).toBeGreaterThan(last);
    last = z;
  }
});

test('changes nothing for a camera on the visible side of the plane', () => {
  const camera = mirror(-2), before = camera.projectionMatrix.clone();
  expect(clipAt(camera, water)).toBe(false);
  expect(camera.projectionMatrix.equals(before)).toBe(true);
});

test('cuts at the same plane where depth starts at zero, as in WebGPU', () => {
  const plain = mirror(), cut = mirror();
  for (const camera of [plain, cut]) { camera.coordinateSystem = WebGPUCoordinateSystem; camera.updateProjectionMatrix(); }
  expect(clipAt(cut, water)).toBe(true);
  let above = 0, below = 0;
  for (let i = 0; i < 4000; i++) {
    const point = new Vector3(4 + ((i * 7.31) % 80) - 40, ((i * 0.173) % 8) - 2, 7 + ((i * 3.77) % 90));
    const a = point.clone().project(plain), b = point.clone().project(cut);
    if (Math.abs(a.x) > 1 || Math.abs(a.y) > 1 || a.z < 0 || a.z > 1 || Math.abs(point.y - 0.01) < 1e-3) continue;
    expect(b.x).toBeCloseTo(a.x, 9);
    expect(b.y).toBeCloseTo(a.y, 9);
    if (point.y > 0.01) { above++; expect(b.z).toBeGreaterThan(0); expect(b.z).toBeLessThanOrEqual(1); } else { below++; expect(b.z).toBeLessThan(0); }
  }
  expect(above).toBeGreaterThan(20);
  expect(below).toBeGreaterThan(20);
});


test('rejects a nonfinite clipping plane without changing the camera projection or its inverse', () => {
  const camera = mirror();
  camera.coordinateSystem = WebGPUCoordinateSystem;
  camera.updateProjectionMatrix();
  const projection = camera.projectionMatrix.clone(), inverse = camera.projectionMatrixInverse.clone();
  expect(clipAt(camera, new Plane(new Vector3(0, 1, 0), NaN))).toBe(false);
  expect(camera.projectionMatrix.equals(projection)).toBe(true);
  expect(camera.projectionMatrixInverse.equals(inverse)).toBe(true);
});
