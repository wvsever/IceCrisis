import { PerspectiveCamera } from 'three';
import { beforeAll, expect, test, vi } from 'vitest';
import { COURSES } from '../src/sim/courses.ts';
import { COUNTDOWN, gridBoat, RATE } from '../src/sim/race.ts';

let still = false, RaceCamera: typeof import('../src/view/race-camera.ts').RaceCamera;
beforeAll(async () => { vi.stubGlobal('matchMedia', () => ({ get matches() { return still; } })); vi.stubGlobal('innerWidth', 1280); ({ RaceCamera } = await import('../src/view/race-camera.ts')); });

/** Follows a boat that stands on the grid from a tick to another one, with so many pictures a second. */
function watch(from: number, to: number, pictures: number, speed = 0, others: { x: number; z: number; yaw: number; there: { value: number } }[] = []) {
  const course = COURSES[0]!, boat = gridBoat(course, 0), camera = new PerspectiveCamera(58, 16 / 9, 0.3, 1500), chase = new RaceCamera(camera), steps = Math.round(((to - from) / RATE) * pictures);
  boat.vx = Math.sin(boat.yaw) * speed; boat.vz = Math.cos(boat.yaw) * speed;
  for (let n = 0; n <= steps; n++) chase.follow({ course, pose: { x: boat.x, y: 0, z: boat.z, yaw: boat.yaw }, boat, lift: 0, others, falls: [], tick: from + ((to - from) * n) / steps, finished: false, results: false }, n ? 1 / pictures : 0);
  return { camera, boat };
}

test('the camera goes the same way however many pictures there are', () => {
  const slow = watch(0, 3 * RATE, 30, 30).camera, quick = watch(0, 3 * RATE, 144, 30).camera;
  expect(slow.position.distanceTo(quick.position)).toBeLessThan(0.02); expect(slow.fov).toBeCloseTo(quick.fov, 0);
});
test('the flight to the grid ends more than a second before the start, and nobody who wants less motion gets one', () => {
  const place = watch(0, 1, 60).camera.position;
  expect(watch(-COUNTDOWN, -COUNTDOWN + 6, 60).camera.position.y).toBeGreaterThan(20);
  expect(watch(-COUNTDOWN, -RATE - 15, 60).camera.position.distanceTo(place)).toBeLessThan(0.05);
  still = true; expect(watch(-COUNTDOWN, -COUNTDOWN + 6, 60).camera.position.distanceTo(place)).toBeLessThan(0.05); still = false;
});
test('a boat between the camera and yours gives way, one beside yours does not', () => {
  const { boat } = watch(0, 1, 60), s = Math.sin(boat.yaw), c = Math.cos(boat.yaw), behind = { x: boat.x - s * 5, z: boat.z - c * 5, yaw: boat.yaw, there: { value: 1 } }, beside = { x: boat.x + c * 3.2, z: boat.z - s * 3.2, yaw: boat.yaw, there: { value: 1 } };
  watch(0, 2 * RATE, 60, 0, [behind, beside]);
  expect(behind.there.value).toBeLessThan(0.2); expect(beside.there.value).toBeGreaterThan(0.8);
});
