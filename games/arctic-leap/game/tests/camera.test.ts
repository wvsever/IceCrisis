import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { FollowCamera } from '../src/camera/camera';
import { isCameraProfile } from '../src/camera/profiles';
import { JUMP } from '../src/simulation/constants';
import type { JumpPrediction } from '../src/simulation/simulation';

const at = { x: 0, y: 0.5, z: 0 };
const aim = JUMP.defaultAngle;
const safe: JumpPrediction = { path: [], end: { x: 1, y: 0.5, z: 8 }, floe: 1, inset: 1, verdict: 'safe', flightTime: 1 };
const water: JumpPrediction = { ...safe, floe: -1, verdict: 'water', inset: -Infinity };
const pose = (c: FollowCamera) => [...c.view.position.toArray(), ...c.view.quaternion.toArray(), c.view.fov];

test('deterministic camera trajectory through aim, flight, missed landing, recovery and restart', () => {
  function replay() {
    const c = new FollowCamera(), frames: number[][] = [];
    c.update(at, 0, aim, 0);
    for (let i = 0; i < 30; i++) {
      if (i === 8) c.release(safe);
      if (i === 28) c.reset();
      c.update({ ...at, z: i < 28 ? i * 0.2 : 0 }, i % 2 ? Math.PI - 0.01 : -Math.PI + 0.01, aim, 1 / 60,
        { mode: i < 8 ? 'ice' : i < 18 ? 'air' : i < 24 ? 'swim' : i < 28 ? 'climb' : 'ice', prediction: i < 8 ? safe : null });
      frames.push(pose(c));
    }
    return frames;
  }
  expect(replay()).toEqual(replay());
  expect(replay().flat().every(Number.isFinite)).toBe(true);
});

test('restart snaps to spawn rather than interpolating across the course', () => {
  const c = new FollowCamera(), fresh = new FollowCamera();
  c.update({ x: 50, y: 5, z: 120 }, 2, aim, 1 / 60, { mode: 'air' });
  c.release(safe);
  c.reset();
  c.update(at, 0, aim, 1 / 60);
  fresh.update(at, 0, aim, 1 / 60);
  expect(pose(c)).toEqual(pose(fresh));
});

test('paused camera does not advance, even with new inputs', () => {
  const c = new FollowCamera();
  c.update(at, 0, aim, 0);
  const before = pose(c);
  c.update({ x: 20, y: 3, z: 40 }, 2, aim, 0, { mode: 'air' });
  expect(pose(c)).toEqual(before);
});

test('aim uses actual direction and anticipation changes framing only for a predicted floe', () => {
  const a = new FollowCamera(), b = new FollowCamera();
  a.update(at, 0, aim, 0, { mode: 'ice', prediction: safe });
  b.update(at, 0, aim, 0, { mode: 'ice', prediction: water });
  expect(a.view.position.toArray()).toEqual(b.view.position.toArray());
  expect(a.view.quaternion.toArray()).not.toEqual(b.view.quaternion.toArray());
  expect(a.view.fov).toBe(b.view.fov);
});

test('released prediction persists in air, and is cleared by recovery', () => {
  const a = new FollowCamera(), b = new FollowCamera();
  a.release(safe); b.release(water);
  a.update(at, 0, aim, 1 / 60, { mode: 'air' });
  b.update(at, 0, aim, 1 / 60, { mode: 'air' });
  expect(a.view.quaternion.toArray()).not.toEqual(b.view.quaternion.toArray());
  a.update(at, 0, aim, 0.1, { mode: 'swim' });
  a.reset();
  a.update(at, 0, aim, 0, { mode: 'air' });
  b.reset();
  b.update(at, 0, aim, 0, { mode: 'air' });
  expect(pose(a)).toEqual(pose(b));
});

test('reduced motion disables dynamic FOV, pitch and prediction framing', () => {
  const c = new FollowCamera();
  c.update(at, 0, JUMP.minAngle, 0, { mode: 'ice', prediction: safe, reducedMotion: true });
  const before = pose(c);
  c.release(safe);
  c.update(at, 0, JUMP.maxAngle, 0.1, { mode: 'air', reducedMotion: true });
  expect(pose(c)).toEqual(before);
  expect(c.view.fov).toBe(58);
});

test('rapid yaw reversal stays close to the true aim and crosses the angular seam continuously', () => {
  const a = new FollowCamera(), b = new FollowCamera();
  a.update(at, Math.PI - 0.01, aim, 0);
  a.update(at, -Math.PI + 0.01, aim, 1 / 60);
  b.update(at, -Math.PI + 0.01, aim, 0);
  expect(a.view.position.distanceTo(b.view.position)).toBeLessThan(0.2);
  a.update(at, 0, aim, 1 / 60, { mode: 'ice', prediction: water });
  b.reset();
  b.update(at, 0, aim, 0, { mode: 'ice', prediction: water });
  // Distance/FOV may still ease, but the shoulder orbit is already aligned to the new aim.
  const orbitYaw = (c: FollowCamera) => Math.atan2(c.view.position.x - 0.9, -c.view.position.z);
  expect(orbitYaw(a)).toBeCloseTo(orbitYaw(b), 8);
});

/** How far beside the line of aim the camera is, seen from the bear. */
const beside = (c: FollowCamera) => Math.atan2(c.view.position.x - 0.9, -c.view.position.z);
const run = (c: FollowCamera, seconds: number, context: Parameters<FollowCamera['update']>[4]) => { for (let t = 0; t < seconds; t += 1 / 60) c.update(at, 0, aim, 1 / 60, context); };

test('off the ice the camera shows the side of the bear, and comes closer', () => {
  for (const mode of ['air', 'swim', 'climb'] as const) {
    const c = new FollowCamera();
    c.update(at, 0, aim, 0);
    run(c, 1.5, { mode: 'ice' });
    expect(beside(c)).toBeCloseTo(0, 3);
    let last = 0;
    for (let t = 0; t < 1; t += 1 / 60) { c.update(at, 0, aim, 1 / 60, { mode }); expect(beside(c) - last).toBeLessThan(0.05); last = beside(c); }
    expect(last).toBeGreaterThan(0.2);
  }
});

test('by the time a jump is aimed the camera is behind the aim again', () => {
  const c = new FollowCamera();
  c.update(at, 0, aim, 0);
  run(c, 1.2, { mode: 'climb' });
  run(c, 0.35, { mode: 'ice', prediction: safe });
  expect(Math.abs(beside(c))).toBeLessThan(0.02);
});

test('reduced motion keeps the camera behind the bear', () => {
  const c = new FollowCamera();
  run(c, 1, { mode: 'climb', reducedMotion: true });
  expect(beside(c)).toBeCloseTo(0, 6);
});

/** Projection of the actual camera, in normalized device coordinates. */
function projected(c: FollowCamera, point: { x: number; y: number; z: number }) {
  c.view.updateMatrixWorld(true);
  return new Vector3(point.x, point.y, point.z).project(c.view);
}

test('portrait framing pulls back and reduces the shoulder offset without changing vertical FOV', () => {
  for (const reducedMotion of [false, true]) {
    const landscape = new FollowCamera(), portrait = new FollowCamera();
    landscape.resize(1600, 900);
    portrait.resize(360, 640);
    const context = { mode: 'ice' as const, prediction: safe, reducedMotion };
    landscape.update(at, 0, aim, 0, context);
    portrait.update(at, 0, aim, 0, context);
    const hero = { ...at, y: at.y + 0.4 };
    expect(portrait.view.position.distanceTo(new Vector3(hero.x, hero.y, hero.z)))
      .toBeGreaterThan(landscape.view.position.distanceTo(new Vector3(hero.x, hero.y, hero.z)));
    expect(portrait.view.position.x).toBeLessThan(landscape.view.position.x);
    expect(portrait.view.fov).toBe(landscape.view.fov);
    for (const point of [hero, safe.end]) {
      const p = projected(portrait, point);
      expect(Math.abs(p.x)).toBeLessThan(1);
      expect(Math.abs(p.y)).toBeLessThan(1);
      expect(p.z).toBeGreaterThan(-1);
      expect(p.z).toBeLessThan(1);
    }
  }
});

test('airborne framing tracks the landing level without moving the desired camera position', () => {
  const high = { ...at, y: 3 };
  const landing = new FollowCamera(), miss = new FollowCamera();
  landing.release({ ...safe, end: { x: 0, y: 0.5, z: 8 } });
  miss.release(water);
  landing.update(high, 0, aim, 0, { mode: 'air' });
  miss.update(high, 0, aim, 0, { mode: 'air' });
  expect(landing.view.position.toArray()).toEqual(miss.view.position.toArray());
  const point = { x: 0, y: 0.5, z: 8 };
  expect(Math.abs(projected(landing, point).y)).toBeLessThan(Math.abs(projected(miss, point).y));
});

test('narrow framing is bounded even at extreme aspect ratios and does not advance when paused', () => {
  const c = new FollowCamera();
  c.resize(1, 1000);
  c.update(at, 0, aim, 0, { mode: 'swim' });
  const before = pose(c);
  expect(before.every(Number.isFinite)).toBe(true);
  expect(c.view.position.distanceTo(new Vector3(at.x, at.y, at.z))).toBeLessThan(10);
  c.resize(640, 360);
  c.update(at, 0, aim, 0, { mode: 'climb' });
  expect(pose(c)).toEqual(before);
});

test('camera profiles accept only supported preference values', () => {
  for (const name of ['auto', 'steady', 'wide']) expect(isCameraProfile(name)).toBe(true);
  for (const value of [undefined, null, '', 'cinematic', 1, {}, 'Wide']) expect(isCameraProfile(value)).toBe(false);
});

test('steady profile holds the same lens and orbit as explicit reduced motion through every mode', () => {
  const steady = new FollowCamera('steady'), reduced = new FollowCamera();
  for (const mode of ['ice', 'air', 'swim', 'climb', 'ice'] as const) {
    steady.release(safe);
    reduced.release(safe);
    for (let i = 0; i < 30; i++) {
      const target = { x: i / 30, y: 0.5 + i / 60, z: i / 15 };
      const yaw = i / 60, pitch = JUMP.minAngle + (JUMP.maxAngle - JUMP.minAngle) * i / 30;
      steady.update(target, yaw, pitch, 1 / 60, { mode, prediction: safe });
      reduced.update(target, yaw, pitch, 1 / 60, { mode, prediction: safe, reducedMotion: true });
      expect(pose(steady)).toEqual(pose(reduced));
    }
  }
});

test('wide framing increases camera distance without changing lens or disabling reduced motion', () => {
  const normal = new FollowCamera(), wide = new FollowCamera('wide');
  for (const mode of ['ice', 'air', 'swim', 'climb'] as const) {
    normal.reset(); wide.reset();
    normal.resize(1280, 720); wide.resize(1280, 720);
    normal.update(at, 0, aim, 0, { mode, reducedMotion: true });
    wide.update(at, 0, aim, 0, { mode, reducedMotion: true });
    const center = new Vector3(at.x + 0.9, at.y + 0.6, at.z);
    expect(wide.view.position.distanceTo(center) / normal.view.position.distanceTo(center)).toBeCloseTo(1.22, 8);
    expect(wide.view.fov).toBe(58);
    expect(wide.view.position.x).toBeCloseTo(normal.view.position.x, 8);
    const before = pose(wide);
    wide.update(at, 0, JUMP.maxAngle, 1 / 60, { mode: 'air', prediction: safe, reducedMotion: true });
    expect(pose(wide)).toEqual(before);
  }
});
