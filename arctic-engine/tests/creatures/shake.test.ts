import { Object3D, Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { Doing } from '../../creatures/breathing.ts';
import { rollAt, Shake } from '../../creatures/shake.ts';

/** Seconds in a step. */
const DT = 1 / 60;
const PACE = { walkSpeed: 0.39, runSpeed: 1.85, swimSpeed: 1.1 };
type Bear = { -readonly [K in keyof Doing]: Doing[K] };

function setup() {
  const model = new Object3D(), chest = new Object3D(), leg = new Object3D(), paw = new Object3D(), head = new Object3D();
  Object.assign(chest, { name: 'chest' }); Object.assign(leg, { name: 'scapulaL' }); Object.assign(head, { name: 'head' });
  model.add(chest); chest.add(leg, head); leg.add(paw);
  chest.rotation.x = Math.PI / 2;
  leg.position.set(0.075, 0.1, 0); paw.position.set(0, 0, 0.5);
  const shake = new Shake(model, PACE), bear: Bear = { mode: 'ice', charge: -1 }, rest = head.quaternion.clone(), start = paw.getWorldPosition(new Vector3());
  let most = 0, slid = 0;
  const play = (seconds: number, change: Partial<Bear> = {}, speed = 0) => {
    Object.assign(bear, change);
    most = slid = 0;
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      shake.release();
      shake.apply(bear, speed, DT);
      model.updateMatrixWorld(true);
      most = Math.max(most, head.quaternion.angleTo(rest));
      slid = Math.max(slid, paw.getWorldPosition(new Vector3()).distanceTo(start));
    }
    return { most, slid, now: head.quaternion.angleTo(rest) };
  };
  return play;
}

test('a bear that climbed out and stands still shakes once, on planted legs', () => {
  const play = setup();
  expect(play(2).most).toBe(0);
  play(1, { mode: 'swim' });
  expect(play(1, { mode: 'climb' }).most).toBe(0);
  const shaken = play(2.5, { mode: 'ice' });
  expect(shaken.most).toBeGreaterThan(0.25);
  expect(shaken.slid).toBeLessThan(0.02);
  expect(shaken.now).toBeCloseTo(0);
  expect(play(3).most).toBe(0);
});

test('moving on or charging a jump ends the shake at once', () => {
  for (const [change, speed] of [[{}, 1], [{ charge: 0.2 }, 0]] as const) {
    const play = setup();
    play(0.2, { mode: 'climb' });
    expect(play(1, { mode: 'ice' }).most).toBeGreaterThan(0.2);
    play(0.15, change, speed);
    expect(play(1, change, speed).most).toBe(0);
  }
});

test('the shake starts and ends without a jerk', () => {
  for (const delay of [0, 0.25, 0.62]) {
    expect(rollAt(0, 1, delay)).toBeCloseTo(0);
    expect(rollAt(1.5, 1, delay)).toBeCloseTo(0);
  }
});

test('a brief interruption cannot freeze or restart the same post-swim shake', () => {
  const play = setup();
  play(0.2, { mode: 'climb' });
  expect(play(0.9, { mode: 'ice' }).most).toBeGreaterThan(0.2);
  play(DT, { charge: 0.2 });
  expect(play(0.2, { charge: -1 }).now).toBeCloseTo(0);
  expect(play(2).most).toBe(0);
  // A new swim and climb still authorizes a new shake.
  play(0.2, { mode: 'swim' });
  play(0.2, { mode: 'climb' });
  expect(play(1, { mode: 'ice' }).most).toBeGreaterThan(0.2);
});
