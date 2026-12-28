import { expect, test } from 'vitest';
import { DRYING, dryCoat, SHEDDING, weather, type Weathering } from '../src/rendering/fur-weather';
import { BEAR, DT } from '../src/simulation/constants';
import type { BearMode } from '../src/simulation/simulation';

function live(state: Weathering, seconds: number, mode: BearMode, height = 0.18, speed = 0, step = DT) {
  for (let end = state.time + seconds; state.time < end - 1e-9;) state = weather(state, Math.min(end, state.time + step), mode, height, speed);
  return state;
}
const swim = (s: Weathering, seconds = 2) => live(s, seconds, 'swim', BEAR.swimHeight, 1);

test('falling in soaks the whole bear at once, and it dries on the ice within twenty to forty seconds', () => {
  const wet = swim(live(dryCoat(), 0.5, 'air'));
  expect(wet).toMatchObject({ wet: 1, line: 1, snow: 0 });
  const half = live(wet, DRYING / 2, 'ice');
  expect(half.wet).toBeCloseTo(0.5, 2);
  // The legs stay wet longest.
  expect(half.line).toBeLessThan(0.7);
  expect(half.line).toBeGreaterThan(0.2);
  expect(DRYING).toBeGreaterThanOrEqual(20);
  expect(DRYING).toBeLessThanOrEqual(40);
  expect(live(wet, DRYING + 0.1, 'ice')).toMatchObject({ wet: 0, line: 0 });
});

test('sliding in from the ice leaves the back dry', () => {
  const wet = swim(live(dryCoat(), 1, 'ice'));
  expect(wet.line).toBeGreaterThan(-BEAR.swimHeight);
  expect(wet.line).toBeLessThan(0.65);
});

test('the result does not depend on the frame rate', () => {
  for (const step of [1 / 144, 1 / 60, 1 / 12]) {
    const s = live(swim(live(dryCoat(), 0.5, 'air')), 10, 'ice', 0.18, 1, step);
    expect(s.wet).toBeCloseTo(1 - 10 / DRYING, 1);
  }
});

test('a landing dusts the paws, running keeps them so, and standing still lets it fall off', () => {
  const landed = live(live(dryCoat(), 0.5, 'air'), 0.1, 'ice');
  expect(landed.snow).toBeGreaterThan(0.3);
  expect(live(landed, 5, 'ice', 0.18, BEAR.runSpeed).snow).toBeGreaterThan(landed.snow);
  expect(live(landed, SHEDDING, 'ice').snow).toBe(0);
  expect(swim(landed).snow).toBe(0);
});

test('stays within bounds, holds while the game is paused and starts afresh with a new run', () => {
  let s = dryCoat();
  const modes: BearMode[] = ['ice', 'air', 'swim', 'climb', 'ice', 'air', 'ice'];
  for (let i = 0; i < 3000; i++) {
    s = weather(s, s.time + (i % 7) * 0.02, modes[Math.floor(i / 40) % modes.length]!, 0, 2);
    for (const v of [s.wet, s.line, s.snow, s.coatSnow]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  }
  const wet = swim(dryCoat());
  expect(weather(wet, wet.time, 'swim', BEAR.swimHeight, 0)).toMatchObject({ wet: 1 });
  expect(weather(wet, 0, 'ice', 0.18, 0)).toMatchObject({ wet: 0, snow: 0, time: 0 });
});

test('upper powder settles at rest, sheds in motion and washes away in water', () => {
  const dusted = live(dryCoat(), 12, 'ice');
  expect(dusted.coatSnow).toBeGreaterThan(0.15);
  expect(dusted.snow).toBe(0);
  const running = live(dusted, 1, 'ice', 0.18, BEAR.runSpeed);
  expect(running.coatSnow).toBeLessThan(dusted.coatSnow);
  expect(running.snow).toBeGreaterThan(0);
  const entering = live(dusted, 0.025, 'swim', BEAR.swimHeight);
  expect(entering.wet).toBeGreaterThan(0);
  expect(entering.wet).toBeLessThan(1);
  expect(entering.coatSnow).toBeGreaterThan(0);
  expect(entering.coatSnow).toBeLessThan(dusted.coatSnow);
  expect(swim(entering)).toMatchObject({ coatSnow: 0, snow: 0, wet: 1 });
});

test('paused or invalid samples cannot alter the coat; reset clears both snow regions', () => {
  const s = live(dryCoat(), 12, 'ice');
  expect(weather(s, s.time, 'swim', -0.5, 1)).toEqual(s);
  expect(weather(s, s.time + DT, 'swim', NaN, 1)).toEqual(s);
  expect(weather(s, 0, 'ice', 0.18, 0)).toEqual(dryCoat());
});

test('a climb sheds upper powder and a shallow contact cannot increase the drying waterline', () => {
  const dusted = live(dryCoat(), 12, 'ice');
  expect(live(dusted, 1, 'climb').coatSnow).toBeLessThan(dusted.coatSnow);
  const shallow = live(dryCoat(), 0.1, 'swim', 0.05);
  expect(shallow.line).toBeCloseTo(0.05);
  expect(live(shallow, 0.1, 'ice').line).toBeLessThanOrEqual(shallow.line);
});

test('constant-state snow settling and shedding agree across sampling rates', () => {
  const sequence = (step: number) => live(live(dryCoat(), 12, 'ice', 0.18, 0, step), 1, 'ice', 0.18, BEAR.runSpeed, step);
  const a = sequence(DT), b = sequence(1 / 144);
  expect(a.coatSnow).toBeCloseTo(b.coatSnow, 8);
  expect(a.snow).toBeCloseTo(b.snow, 8);
});
