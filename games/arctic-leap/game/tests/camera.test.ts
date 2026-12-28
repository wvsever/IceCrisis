import { expect, test } from 'vitest';
import { FollowCamera } from '../src/camera/camera';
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
