import { expect, test } from 'vitest';
import { Object3D, Quaternion, Vector3 } from 'three';
import { BearLook } from '../src/rendering/bear-look';
import { DT } from '../src/simulation/constants';

/** A neck of three joints that points ahead, +Z, like that of the bear. */
function setup() {
  const model = new Object3D(), joints = ['neck1', 'neck2', 'head'].map((name) => { const o = new Object3D(); o.name = name; return o; });
  joints[0]!.rotation.x = Math.PI / 2;
  joints[0]!.position.y = 0.5;
  joints[1]!.position.y = joints[2]!.position.y = 0.1;
  model.add(joints[0]!); joints[0]!.add(joints[1]!); joints[1]!.add(joints[2]!);
  const look = new BearLook(model), head = joints[2]!;
  const ahead = () => { model.updateMatrixWorld(true); return new Vector3(0, 1, 0).applyQuaternion(head.getWorldQuaternion(new Quaternion())); };
  const run = (target: Vector3 | null, seconds: number) => { for (let t = 0; t < seconds; t += DT) { look.release(); look.apply(target, DT); } };
  return { look, joints, ahead, run };
}

test('the head turns to a fish beside it and back again', () => {
  const { ahead, run } = setup(), target = new Vector3(0.5, 0.5, 0.9), rest = ahead();
  run(target, 0.4);
  const wanted = target.clone().sub(new Vector3(0, 0.5, 0.2)).normalize();
  expect(ahead().angleTo(wanted)).toBeLessThan(rest.angleTo(wanted) * 0.35);
  run(null, 1);
  expect(ahead().angleTo(rest)).toBeLessThan(1e-3);
});

test('it never turns further than a neck can, and repeated pictures do not add up', () => {
  const { ahead, run } = setup(), rest = ahead();
  run(new Vector3(0, 0.5, -3), 3);
  expect(ahead().angleTo(rest)).toBeLessThan(0.9);
});

test('without a target the pose of the clips is left alone', () => {
  const { joints, run } = setup(), before = joints.map((j) => j.quaternion.clone());
  run(null, 0.5);
  joints.forEach((j, i) => expect(j.quaternion.equals(before[i]!)).toBe(true));
});
