import { expect, test } from 'vitest';
import { FISH } from '../src/simulation/constants';
import { fishPose, type Fish } from '../src/simulation/course';
import { fishFallbackPitch, fishVisualHeading } from '../src/rendering/fish-motion';

const fish: Fish = { id: 0, gap: 0, center: { x: 0, z: 0 }, heading: 0.7, span: 2, period: 4, offset: 0.31 };
const at = (elapsed: number, model = fish) => fishPose(model, elapsed - model.offset);
const heading = (elapsed: number, model = fish) => fishVisualHeading(model, at(elapsed, model));
const angle = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test('underwater turns are continuous at leap exit and next takeoff, including offset clocks', () => {
  for (const boundary of [0, FISH.leapTime, fish.period, fish.period + FISH.leapTime]) {
    expect(angle(heading(boundary - 0.0001), heading(boundary + 0.0001))).toBeLessThan(0.001);
  }
  expect(angle(heading(FISH.leapTime + 0.16), fish.heading)).toBeCloseTo(Math.PI / 2, 6);
  expect(angle(heading(fish.period - 0.16), fish.heading)).toBeCloseTo(Math.PI / 2, 6);
  expect(angle(heading(2), fish.heading + Math.PI)).toBeLessThan(1e-8);
});

test('both turning directions preserve airborne heading, return direction and authoritative poses', () => {
  for (const model of [fish, { ...fish, id: 1 }]) {
    for (let t = 0.005; t < FISH.leapTime; t += 0.01) {
      expect(angle(heading(t, model), model.heading)).toBeLessThan(1e-8);
    }
    const p = at(FISH.leapTime + 0.16, model), before = { ...p };
    const h = fishVisualHeading(model, p);
    expect(p).toEqual(before);
    expect(h - model.heading).toBeCloseTo((model.id % 2 === 0 ? 1 : -1) * Math.PI / 2, 6);
    expect(fishVisualHeading(model, p)).toBe(h);
  }
});

test('short underwater return remains finite and continuous without overlapping turns', () => {
  const short = { ...fish, period: FISH.leapTime + 0.1 };
  expect(angle(heading(FISH.leapTime + 0.05, short), fish.heading + Math.PI)).toBeLessThan(1e-8);
  expect(angle(heading(short.period - 0.00001, short), heading(short.period + 0.00001, short))).toBeLessThan(0.001);
});

test('fallback flight pitch is continuous at both phase boundaries and follows the ballistic tangent in flight', () => {
  const pitch = (t: number) => fishFallbackPitch(at(t));
  expect(Math.abs(pitch(0.0001))).toBeLessThan(0.001);
  expect(Math.abs(pitch(FISH.leapTime - 0.0001))).toBeLessThan(0.001);
  expect(pitch(FISH.leapTime + 0.01)).toBe(0);
  expect(pitch(0.3)).toBeCloseTo(-at(0.3).pitch, 10);
  expect(pitch(FISH.leapTime - 0.3)).toBeGreaterThan(0);
});
