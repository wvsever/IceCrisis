import { PerspectiveCamera } from 'three';
import { beforeAll, expect, test, vi } from 'vitest';
import { COURSES } from '../src/sim/courses.ts';
import { fallsOf, COUNTDOWN, gridBoat, newRace, RATE } from '../src/sim/race.ts';
import { SLALOM } from '../src/sim/slalom.ts';
import { swell } from '../src/sim/calving.ts';

let still = false, RaceCamera: typeof import('../src/view/race-camera.ts').RaceCamera;
beforeAll(async () => { vi.stubGlobal('matchMedia', () => ({ get matches() { return still; } })); vi.stubGlobal('innerWidth', 1280); ({ RaceCamera } = await import('../src/view/race-camera.ts')); });

/** Follows a boat that stands on the grid from a tick to another one, with so many pictures a second. */
function watch(from: number, to: number, pictures: number, speed = 0, others: { x: number; z: number; yaw: number; there: { value: number } }[] = []) {
  const course = COURSES[0]!, boat = gridBoat(course, 0), camera = new PerspectiveCamera(58, 16 / 9, 0.3, 1500), chase = new RaceCamera(camera), steps = Math.round(((to - from) / RATE) * pictures);
  boat.vx = Math.sin(boat.yaw) * speed; boat.vz = Math.cos(boat.yaw) * speed;
  for (let n = 0; n <= steps; n++) chase.follow({ course, pose: { x: boat.x, y: 0, z: boat.z, yaw: boat.yaw }, boat, lift: 0, others, falls: [], tick: from + ((to - from) * n) / steps, finished: false, results: false, snow: null }, n ? 1 / pictures : 0);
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
test('on an open sea the camera stays above the water and moves less than the boat', () => {
  const race = newRace(SLALOM, 1, 3), boat = race.boats[0]!, camera = new PerspectiveCamera(58, 16 / 9, 0.3, 1500), chase = new RaceCamera(camera), eyes: number[] = [], boats: number[] = [];
  for (let n = 0; n < 60 * RATE; n++) {
    const p = SLALOM.pointAt(n * 0.45), falls = fallsOf(race, n), lift = swell(falls, p.x, p.z, 9).h, y = Math.max(0, Math.sin(n / 14)) * 1.2, yaw = Math.atan2(p.tx, p.tz);
    Object.assign(boat, { x: p.x, z: p.z, yaw, vx: p.tx * 27, vz: p.tz * 27, y }); if (n % 88 === 44) chase.land(1.2);
    chase.follow({ course: SLALOM, pose: { x: p.x, y, z: p.z, yaw }, boat, lift, others: [], falls, tick: n, finished: false, results: false, snow: null }, 1 / RATE);
    const { x, y: eye, z } = camera.position; expect(eye).toBeGreaterThan(swell(falls, x, z, 9).h + 1); eyes.push(eye); boats.push(lift + y);
  }
  const hurry = (all: number[]) => Math.sqrt(all.slice(120).reduce((sum, _, n, a) => sum + (n > 1 ? (a[n]! - 2 * a[n - 1]! + a[n - 2]!) ** 2 : 0), 0) / all.length) * RATE ** 2;
  expect(hurry(eyes)).toBeLessThan(hurry(boats) / 2);
});
