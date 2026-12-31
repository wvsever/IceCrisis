import { AnimationClip, Object3D, QuaternionKeyframeTrack, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { Mover } from '../../creatures/mover.ts';

const DT = 1 / 60, PACE = { walkSpeed: 0.65, runSpeed: 2.4, swimSpeed: 1.6 };

/** A chest with one bent front leg, a head and a belly, at a scale. */
function setup(size: number) {
  const root = new Object3D(), model = new Object3D(), joints: Record<string, Object3D> = {};
  const joint = (name: string, parent: Object3D, x: number, y: number, z: number) => { const o = new Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); joints[name] = o; return o; };
  root.add(model); model.scale.setScalar(size);
  const chest = joint('chest', model, 0, 0.5, 0); joint('head', chest, 0, 0.1, 0.3); joint('belly', model, 0, 0.4, 0);
  joint('fingersL', joint('pawL', joint('forearmL', joint('upperarmL', chest, 0.1, 0, 0), 0, -0.2, -0.08), 0, -0.2, 0.08), 0, -0.08, 0.03);
  model.animations = [new AnimationClip('idle', 1, [new QuaternionKeyframeTrack('head.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])])];
  const mover = new Mover(model, PACE); mover.pose({ idle: 1 }, 0);
  const frame = (x: number, higher: ((x: number, z: number) => number) | null = null) => { mover.pose({ idle: 1 }, DT); root.position.x = x; mover.settle({ mode: 'ice', charge: -1 }, 0, DT, higher); model.updateMatrixWorld(true); };
  return { root, mover, joints, frame };
}

test('the belly of a large bear swings as far for its size as that of a small one', () => {
  const furthest = [1, 1.6].map((size) => { const { joints, frame } = setup(size); let least = 0; for (let i = 0; i < 5; i++) frame(0); for (let i = 0; i < 40; i++) { frame(i * 0.05 * size); least = Math.min(least, joints.belly!.position.x); } return least; });
  expect(furthest[0]).toBeLessThan(-0.001);
  expect(furthest[1]).toBeCloseTo(furthest[0]!, 6);
});

test('a paw follows the snow, says so, and goes back', () => {
  const { mover, joints, frame } = setup(1.6), toes = joints.fingersL!, height = () => toes.getWorldPosition(new Vector3()).y;
  frame(0); const flat = height();
  for (let i = 0; i < 60; i++) frame(0, () => 0.05);
  expect(height() - flat).toBeCloseTo(0.05, 3); expect(mover.raised(toes)).toBeCloseTo(0.05, 3);
  for (let i = 0; i < 60; i++) frame(0);
  expect(height()).toBeCloseTo(flat, 3); expect(mover.raised(toes)).toBeCloseTo(0, 3);
});

test('nothing adds up over many pictures at rest', () => {
  const { joints, frame } = setup(1.6), turned = () => Object.values(joints).map((o) => o.quaternion.toArray());
  // Every part has its own rhythm, so only bounds hold: no joint may walk away.
  frame(0); const before = turned(); for (let i = 0; i < 1200; i++) frame(0);
  turned().forEach((q, n) => q.forEach((v, k) => expect(Math.abs(v - before[n]![k]!)).toBeLessThan(0.2)));
});
