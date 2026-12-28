import { AnimationClip, Object3D, VectorKeyframeTrack } from 'three';
import { expect, test } from 'vitest';
import { FishAnimation } from '../src/rendering/animation';
import { FISH } from '../src/simulation/constants';

function setup(leapLength = FISH.leapTime) {
  const model = new Object3D(), swim = new Object3D(), leap = new Object3D();
  swim.name = 'swimMarker'; leap.name = 'leapMarker';
  model.add(swim, leap);
  model.animations = [
    new AnimationClip('swim', 1, [new VectorKeyframeTrack('swimMarker.position', [0, 1], [0, 1, 0, 1, 1, 0])]),
    new AnimationClip('leap', leapLength, [new VectorKeyframeTrack('leapMarker.position', [0, leapLength], [0, 1, 0, 1, 1, 0])]),
  ];
  const animation = new FishAnimation(model);
  const sample = (elapsed: number, seconds = 1 / 60, time = elapsed) => {
    animation.update(elapsed < FISH.leapTime, elapsed, seconds, time);
    return { swimWeight: swim.position.y, leapWeight: leap.position.y, leapX: leap.position.x, swimX: swim.position.x };
  };
  return { sample };
}

test('launch blends from swimming to the authored leap and then follows its normalized phase', () => {
  const { sample } = setup(2);
  expect(sample(0).swimWeight).toBeCloseTo(1);
  expect(sample(0.06).leapWeight).toBeCloseTo(0.5);
  const apex = sample(FISH.leapTime / 2);
  expect(apex.leapWeight).toBeCloseTo(1);
  expect(apex.leapX).toBeCloseTo(0.5);
  expect(apex.swimWeight).toBeCloseTo(0);
});

test('re-entry fades the final leap pose rather than resetting to its start', () => {
  const { sample } = setup();
  const before = sample(FISH.leapTime - 0.0001);
  const at = sample(FISH.leapTime);
  expect(at.leapX).toBeCloseTo(before.leapX, 4);
  expect(at.leapWeight).toBeCloseTo(1);
  const blend = sample(FISH.leapTime + 0.06);
  expect(blend.leapWeight).toBeCloseTo(0.5);
  expect(blend.leapX).toBeCloseTo(0.5, 3);
  expect(blend.swimWeight).toBeCloseTo(0.5);
  expect(sample(FISH.leapTime + 0.13).swimWeight).toBeCloseTo(1);
});

test('sampling is independent of frame duration, skipped frames, pauses and restart history', () => {
  const a = setup(), b = setup();
  for (let t = 0; t < FISH.leapTime + 0.05; t += 1 / 120) a.sample(t, 1 / 120);
  const expected = a.sample(FISH.leapTime + 0.05);
  expect(b.sample(FISH.leapTime + 0.05, 2)).toEqual(expected);
  expect(b.sample(FISH.leapTime + 0.05, 0)).toEqual(expected);
  expect(b.sample(0, 0)).toEqual(setup().sample(0, 0));
});

test('all sampled weights remain normalized across launch, flight and underwater recovery', () => {
  const { sample } = setup();
  for (let t = 0; t < 4; t += 0.007) {
    const { swimWeight, leapWeight } = sample(t);
    expect(swimWeight + leapWeight).toBeCloseTo(1, 6);
    expect(swimWeight).toBeGreaterThanOrEqual(0);
    expect(leapWeight).toBeGreaterThanOrEqual(0);
  }
});
