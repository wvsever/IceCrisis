import { expect, test } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { PawLevel } from '../src/rendering/bear-paws';
import { DT } from '../src/simulation/constants';

/** One hind leg: hip at 0.45 m, knee a little ahead, foot below. */
function setup() {
  const model = new Object3D(), joints = ['thigh.L', 'shin.L', 'foot.L', 'toes.L'].map((name) => { const o = new Object3D(); o.name = name; return o; });
  const places = [[0.1, 0.45, 0], [0, -0.18, 0.08], [0, -0.18, -0.1], [0, -0.06, 0.1]] as const;
  joints.forEach((o, i) => { o.position.fromArray(places[i]!); (i ? joints[i - 1]! : model).add(o); });
  const paws = new PawLevel(model), at = (i: number) => { model.updateMatrixWorld(true); return joints[i]!.getWorldPosition(new Vector3()); };
  const run = (higher: ((x: number, z: number) => number) | null, seconds: number) => { for (let t = 0; t < seconds; t += DT) { paws.release(); paws.apply(higher, DT); } };
  return { model, joints, paws, at, run };
}

test('a paw follows the snow under it, the bones keep their length and the foot keeps its direction', () => {
  for (const step of [0.04, 0.02, -0.01]) {
    const { at, run, joints } = setup(), before = [0, 1, 2, 3].map(at), heading = at(3).sub(at(2));
    run(() => step, 1);
    const after = [0, 1, 2, 3].map(at);
    expect(after[3]!.y - before[3]!.y).toBeCloseTo(step, 3);
    expect(after[3]!.x).toBeCloseTo(before[3]!.x, 3);
    expect(after[3]!.z).toBeCloseTo(before[3]!.z, 3);
    for (const i of [1, 2, 3]) expect(after[i]!.distanceTo(after[i - 1]!)).toBeCloseTo(joints[i]!.position.length(), 6);
    expect(after[3]!.clone().sub(after[2]!).distanceTo(heading)).toBeLessThan(1e-6);
    // The knee stays in front.
    expect(after[1]!.z).toBeGreaterThan(0.03);
  }
});

test('a leg that cannot reach stretches no further than its bones', () => {
  const { at, run } = setup();
  run(() => -0.3, 2);
  expect(at(0).distanceTo(at(2))).toBeLessThan(at(0).distanceTo(at(1)) + at(1).distanceTo(at(2)));
  expect(at(2).toArray().every(Number.isFinite)).toBe(true);
});

test('it moves gradually, and off the ice the pose of the clips comes back', () => {
  const { at, run, joints, paws } = setup(), pose = joints.map((j) => j.quaternion.clone());
  let last = at(3).y;
  for (let i = 0; i < 30; i++) { run(() => 0.05, DT); const y = at(3).y; expect(y - last).toBeLessThan(0.02); last = y; }
  run(null, 1);
  paws.release();
  joints.forEach((j, i) => expect(j.quaternion.angleTo(pose[i]!)).toBeLessThan(1e-6));
});
