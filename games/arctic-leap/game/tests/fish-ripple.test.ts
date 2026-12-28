import type { Group, Mesh, ShaderMaterial } from 'three';
import { expect, test } from 'vitest';
import { Cues } from '../src/rendering/cues';
import { emergence, fishRipple, reentry, REENTRY_RIPPLE_TIME } from '../src/rendering/fish-ripple';
import { FISH } from '../src/simulation/constants';
import { fishPose } from '../src/simulation/course';
import { defaultCourse } from './helpers';

const fish = { ...defaultCourse().fish[0]!, offset: 0, period: 4, heading: 0.9 };
const at = (time: number) => fishRipple(fish, time, fishPose(fish, time).cue);

test('anticipation converges at the exact rising water crossing, independent of phase or cycle', () => {
  const crossing = fishPose(fish, emergence);
  expect(crossing.y).toBeCloseTo(0, 10);
  expect(crossing.pitch).toBeGreaterThan(0);
  const a = at(fish.period - 0.8)!, b = at(fish.period - 0.1)!;
  expect(a.anticipation).toBe(true);
  expect(a.at.x).toBeCloseTo(crossing.x, 10);
  expect(a.at.z).toBeCloseTo(crossing.z, 10);
  expect(a.at).toEqual(b.at);
  expect(b.radius).toBeLessThan(a.radius);
  expect(b.opacity).toBeGreaterThan(a.opacity);
  expect(at(fish.period + emergence / 2)!.opacity).toBeCloseTo(0.475, 10);
  expect(at(FISH.leapTime / 2)).toBeNull();
});

test('re-entry remains at the descending crossing, expands and fades through the underwater transition', () => {
  const crossing = fishPose(fish, reentry);
  expect(crossing.y).toBeCloseTo(0, 10);
  expect(crossing.pitch).toBeLessThan(0);
  expect(at(reentry - 0.001)).toBeNull();
  const a = at(reentry + 0.001)!, b = at(reentry + REENTRY_RIPPLE_TIME / 2)!;
  expect(a.anticipation).toBe(false);
  expect(a.at.x).toBeCloseTo(crossing.x, 10);
  expect(a.at.z).toBeCloseTo(crossing.z, 10);
  expect(a.at).toEqual(b.at);
  expect(b.radius).toBeGreaterThan(a.radius);
  expect(b.opacity).toBeLessThan(a.opacity);
  expect(at(reentry + REENTRY_RIPPLE_TIME + 0.01)).toBeNull();
});

test('offset and negative time produce the same deterministic crossing', () => {
  const elapsed = reentry + 0.12;
  const a = at(elapsed)!;
  const b = fishRipple({ ...fish, offset: 1.5 }, elapsed - 1.5 - fish.period, 0)!;
  expect(a.at).toEqual(b.at);
  expect(a.radius).toBeCloseTo(b.radius, 10);
  expect(a.opacity).toBeCloseTo(b.opacity, 10);
});

test('the existing mark is reused, re-entry does not show through the bear, and catch/reset hides it', () => {
  const cues = new Cues({ ...defaultCourse(), fish: [fish] });
  const mark = cues.group.children[0]!;
  const count = cues.group.children.length;
  const bear = { x: fish.center.x, y: 1, z: fish.center.z };
  const time = fish.period - 0.1;
  cues.showFish(0, fish, time, fishPose(fish, time).cue, bear);
  expect(mark.visible).toBe(true);
  expect(mark.getObjectByName('through')!.visible).toBe(true);
  cues.showFish(0, fish, reentry + 0.1, 0, bear);
  expect(mark.visible).toBe(true);
  expect(mark.getObjectByName('through')!.visible).toBe(false);
  expect(cues.group.children.length).toBe(count);
  cues.hideFish(0);
  expect(mark.visible).toBe(false);
  cues.showFish(0, fish, reentry + 0.1, 0, bear);
  cues.reset();
  expect(mark.visible).toBe(false);
  cues.dispose();
});

test('a cue of less use is fainter in the same place', () => {
  const cues = new Cues({ ...defaultCourse(), fish: [fish] }), mark = cues.group.children[0]! as Group, time = fish.period - 0.1, bear = { x: 0, y: 0, z: 0 };
  const seen = [1, 0.25].map((strength) => {
    cues.showFish(0, fish, time, fishPose(fish, time).cue, bear, strength);
    return { at: mark.position.clone(), size: mark.scale.x, opacity: ((mark.children[0] as Mesh).material as ShaderMaterial).uniforms.uOpacity!.value as number };
  });
  expect(seen[1]!.opacity).toBeCloseTo(seen[0]!.opacity / 4, 10);
  expect(seen[1]!.at).toEqual(seen[0]!.at);
  expect(seen[1]!.size).toBe(seen[0]!.size);
  cues.dispose();
});
