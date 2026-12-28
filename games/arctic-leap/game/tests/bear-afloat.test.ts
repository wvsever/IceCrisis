import { expect, test } from 'vitest';
import { Afloat, plunge, roomForHead } from '../src/rendering/bear-afloat';
import { DT, RECOVERY } from '../src/simulation/constants';
import { floePose, toLocal, toWorld } from '../src/simulation/course';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { createGame, type Bear } from '../src/simulation/simulation';
import { generateCourse } from '../src/world/generate';

const course = generateCourse(2), swimming = (): Bear => ({ ...createGame(course).bear, mode: 'swim' });

test('a bear that falls in dives, never deep, and comes to rest where the rules have it', () => {
  for (const speed of [2, 5, 9]) {
    let lowest = 0, last = 0;
    for (let t = 0; t < 3; t += DT) {
      const { height } = plunge(speed, t);
      expect(Math.abs(height - last)).toBeLessThan(0.05);
      lowest = Math.min(lowest, height); last = height;
    }
    expect(lowest).toBeLessThan(-0.05);
    expect(lowest).toBeGreaterThan(-0.3);
    expect(Math.abs(last)).toBeLessThan(0.003);
  }
  expect(plunge(5, 0).height).toBe(0);
  expect(plunge(0, 1).height).toBe(0);
});

test('the head of a bear against any edge, from any direction, stays out of the ice', () => {
  let drawnBack = 0;
  for (const floe of course.floes) {
    const pose = floePose(floe, 3), { outline } = FLOE_SHAPES[floe.model];
    for (let turn = 0; turn < 2 * Math.PI; turn += 0.2) {
      // As close as the rules let it swim.
      let x = Math.sin(turn) * 9, z = Math.cos(turn) * 9;
      for (let i = 0; i < 400 && edgeInfo(outline, x, z).inset < -RECOVERY.bodyClearance; i++) { x -= Math.sin(turn) * 0.02; z -= Math.cos(turn) * 0.02; }
      const p = toWorld(pose, x, z), at = { x: p.x, y: 0, z: p.z };
      for (let yaw = 0; yaw < 2 * Math.PI; yaw += 0.3) {
        const back = roomForHead(course, at, yaw, 3), ahead = 0.74 - back, nose = toLocal(pose, at.x + Math.sin(yaw) * ahead, at.z + Math.cos(yaw) * ahead);
        expect(back).toBeLessThanOrEqual(0.5);
        expect(edgeInfo(outline, nose.x, nose.z).inset).toBeLessThan(0.02);
        if (back > 0) drawnBack++;
      }
    }
  }
  expect(drawnBack).toBeGreaterThan(100);
  expect(roomForHead(course, { x: 500, y: 0, z: 500 }, 0, 3)).toBe(0);
});

test('when the paws hold the edge, a climbing bear is where the clip expects it, without a jump on the way', () => {
  const floe = course.floes[1]!, pose = floePose(floe, 0), { outline } = FLOE_SHAPES[floe.model];
  let z = -9;
  while (edgeInfo(outline, 0, z).inset < -RECOVERY.bodyClearance) z += 0.01;
  const p = toWorld(pose, 0, z), centre = toWorld(pose, 0, 0), at = { x: p.x, y: 0, z: p.z }, yaw = Math.atan2(centre.x - p.x, centre.z - p.z), afloat = new Afloat(), bear = swimming();
  afloat.update(course, { ...bear, mode: 'air', velocity: { x: 0, y: -5, z: 0 } }, at, yaw, 0, DT);
  for (let i = 0; i < 30; i++) afloat.update(course, bear, at, yaw, 0, DT);
  expect(afloat.back).toBeGreaterThan(0.2);
  let last = afloat.back;
  for (let time = DT; time < 0.4; time += DT) {
    afloat.update(course, { ...bear, mode: 'climb', climb: { ...bear.climb, time } }, at, yaw, time, DT);
    expect(last - afloat.back).toBeLessThan(0.06);
    last = afloat.back;
    if (time >= 0.3) expect([afloat.back, afloat.height, afloat.pitch].map(Math.abs)).toEqual([0, 0, 0]);
  }
  afloat.update(course, { ...bear, mode: 'ice' }, at, yaw, 1, DT);
  expect(afloat.back).toBe(0);
});
