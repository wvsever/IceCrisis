import { expect, test } from 'vitest';
import { FUR_MOTION_LIMIT, FurMotionHistory } from '../../../../arctic-engine/creatures/fur-motion.ts';
import { CoatHistory, dryCoat } from '../../../../arctic-engine/creatures/fur-weather.ts';
import { createGame } from '../src/simulation/simulation';
import { makeCourse, makeFloe } from './helpers';

const game = () => createGame(makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7.5)]));
const magnitude = (v: readonly number[]) => Math.hypot(...v);

test('regional guide response is bounded, damped, root-frame and replay independent of draw sampling', () => {
  function replay(drawEvery: number) {
    const s = game(), h = new CoatHistory(), trace = [];
    for (let tick = 1; tick <= 900; tick++) {
      s.tick = tick;
      s.bear.mode = tick < 200 ? 'ice' : tick < 260 ? 'air' : tick < 400 ? 'swim' : tick < 500 ? 'climb' : 'ice';
      s.bear.velocity.x = tick < 200 ? 1.8 : tick < 260 ? 9 : tick < 500 ? 1 : 0;
      s.bear.velocity.z = Math.sin(tick / 23);
      s.bear.yaw = tick / 77;
      expect(h.advance(s)).toBe(true);
      const at = h.sample();
      expect(at.motion).toBeDefined();
      for (const v of [at.motion!.short, at.motion!.long]) {
        expect(magnitude(v)).toBeLessThanOrEqual(FUR_MOTION_LIMIT + 1e-9);
        expect(v.every(Number.isFinite)).toBe(true);
      }
      if (tick % drawEvery === 0) for (const alpha of [0, 0.1, 0.75, 1, 0.2]) h.sample(alpha);
      expect(h.sample()).toEqual(at);
      trace.push(at);
    }
    return trace;
  }
  expect(replay(1)).toEqual(replay(11));
});

test('long coat responds more than short coat; water and snow reduce motion', () => {
  const dry = new FurMotionHistory(), wet = new FurMotionHistory(), snowy = new FurMotionHistory(), s = game();
  s.bear.velocity.z = 2;
  for (let tick = 1; tick <= 180; tick++) {
    s.tick = tick;
    expect(dry.advance(s, dryCoat())).toBe(true);
    expect(wet.advance(s, { ...dryCoat(), wet: 1 })).toBe(true);
    expect(snowy.advance(s, { ...dryCoat(), coatSnow: 1 })).toBe(true);
  }
  const a = dry.sample();
  expect(magnitude(a.long)).toBeGreaterThan(magnitude(a.short));
  expect(magnitude(wet.sample().long)).toBeLessThan(magnitude(a.long));
  expect(magnitude(snowy.sample().long)).toBeLessThan(magnitude(a.long));
});

test('motion history restores exactly, rejects gaps and duplicate ticks, and resets', () => {
  const s = game(), original = new CoatHistory(), restored = new CoatHistory();
  s.bear.velocity.x = 2;
  for (let tick = 1; tick <= 30; tick++) {
    s.tick = tick;
    expect(original.advance(s)).toBe(true);
  }
  const snapshot = original.snapshot();
  restored.restore(snapshot);
  expect(restored.sample(0.35)).toEqual(original.sample(0.35));
  expect(restored.advance(s)).toBe(false);
  s.tick = 32;
  expect(restored.advance(s)).toBe(false);
  s.tick = 31;
  expect(restored.advance(s)).toBe(true);
  expect(original.advance(s)).toBe(true);
  expect(restored.sample()).toEqual(original.sample());
  restored.reset();
  expect(restored.sample()).toEqual(dryCoat());
  expect(() => restored.restore({ ...snapshot, motion: undefined })).toThrow();
});

test('invalid input cannot mutate guide state or accept invalid snapshots', () => {
  const h = new FurMotionHistory(), s = game();
  s.tick = 1;
  s.bear.yaw = NaN;
  expect(h.advance(s, dryCoat())).toBe(false);
  expect(h.snapshot().tick).toBe(0);
  expect(() => h.restore({ ...h.snapshot(), lastVelocity: [Infinity, 0] })).toThrow();
  expect(h.sample()).toEqual({ short: [0, 0], long: [0, 0] });
});
