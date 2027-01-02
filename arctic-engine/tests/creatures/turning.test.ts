import { Object3D, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { turn } from '../../core/angles.ts';
import { PawLevel } from '../../creatures/paw-level.ts';
import { Turning } from '../../creatures/turning.ts';

const DT = 1 / 60;
function setup() {
  const model = new Object3D(), joint = (name: string, parent: Object3D, z: number) => { const o = new Object3D(); o.name = name; o.position.z = z; parent.add(o); return o; };
  const pelvis = joint('pelvis', model, -0.2), tail = joint('tail', pelvis, -0.3), chest = joint('chest', model, 0.2), head = joint('head', joint('neck2', joint('neck1', chest, 0.2), 0.1), 0.1), nose = joint('nose', head, 0.2);
  return { model, turning: new Turning(model), joints: { pelvis, tail, chest, head, nose } };
}
const way = (o: Object3D) => { const v = new Vector3(0, 0, 1).transformDirection(o.matrixWorld); return Math.atan2(v.x, v.z); };
const run = (rate: number, seconds: number, speed = 5, dt = DT) => { const s = setup(); let yaw = 0; for (let t = 0; t < seconds - 1e-6; t += dt) { s.turning.release(); yaw += rate * dt; s.turning.follow(yaw, speed, dt); s.model.rotation.set(0, yaw + s.turning.yaw, s.turning.roll, 'YXZ'); s.turning.apply(); s.model.updateMatrixWorld(true); } return { ...s, yaw }; };

test('in a turn the head goes first and the hindquarters come last, both ways alike', () => {
  for (const side of [1, -1]) {
    const { joints, yaw, turning } = run(side * 2, 1.5, 0), off = (o: Object3D) => turn(way(o) - yaw) * side;
    expect(off(joints.head)).toBeGreaterThan(0.1); expect(off(joints.chest)).toBeCloseTo(0, 4); expect(off(joints.pelvis)).toBeLessThan(-0.15); expect(turning.bend * side).toBeCloseTo(2 / 6, 1);
  }
});
test('it leans into the turn only at speed, and is straight again after it', () => {
  expect(run(2, 1, 0).turning.roll).toBeCloseTo(0, 6); expect(run(2, 1, 5).turning.roll).toBeLessThan(-0.05); expect(run(-2, 1, 5).turning.roll).toBeGreaterThan(0.05);
  const { turning, yaw } = run(3, 1); for (let n = 0; n < 120; n++) turning.follow(yaw, 5, DT); expect(turning.bend).toBeCloseTo(0, 3); expect(turning.roll).toBeCloseTo(0, 3);
});
test('a turn right round stays within what a spine can do, and passes smoothly over the south', () => {
  const { turning } = setup(); let most = 0, jump = 0, before = 0; for (let n = 0, yaw = 3; n < 90; n++) { yaw += 3.1 * (1 - Math.exp(-11 * DT)) * Math.exp(-11 * DT * n); turning.follow(Math.atan2(Math.sin(yaw), Math.cos(yaw)), 5, DT); most = Math.max(most, Math.abs(turning.bend)); jump = Math.max(jump, Math.abs(turning.bend - before)); before = turning.bend; }
  expect(most).toBeGreaterThan(0.2); expect(most).toBeLessThanOrEqual(0.6); expect(jump).toBeLessThan(0.14);
});
test('pictures of another length show nearly the same bend', () => { expect(run(2, 1, 5, 1 / 30).turning.bend).toBeCloseTo(run(2, 1, 5, 1 / 120).turning.bend, 1); });
test('the joints go back to the pose of the clips', () => { const { joints, turning } = run(2, 1); turning.release(); for (const o of Object.values(joints)) expect(Math.abs(o.quaternion.w)).toBeCloseTo(1, 9); });
test('a paw makes up for a body that leans, without calling it snow', () => {
  const model = new Object3D(), joint = (name: string, parent: Object3D, x: number, y: number, z: number) => { const o = new Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); return o; };
  const toes = joint('fingersL', joint('pawL', joint('forearmL', joint('upperarmL', model, 0.1, 0.5, 0), 0, -0.2, -0.08), 0, -0.2, 0.08), 0, -0.08, 0.03), paws = new PawLevel(model), height = () => toes.getWorldPosition(new Vector3()).y, flat = height();
  paws.apply(null, DT, () => 0.03); expect(height() - flat).toBeCloseTo(0.03, 3); expect(paws.raised(toes)).toBe(0);
});
