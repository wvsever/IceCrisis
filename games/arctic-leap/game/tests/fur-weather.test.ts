import { expect, test } from 'vitest';
import { CoatHistory, DRYING, dryCoat, SHEDDING, weather, type Weathering } from '../../../../arctic-engine/creatures/fur-weather.ts';
import { BEAR, DT } from '../src/simulation/constants';
import { createGame, idleControls, stepGame, type BearMode, type Controls } from '../src/simulation/simulation';
import { makeCourse, makeFloe, standAt } from './helpers';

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

test('fixed-tick coat replay survives different draw batching through a real splash and climb', () => {
  function replay(drawEvery: number) {
    const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7.5), makeFloe(2, 0, 60)]);
    const state = createGame(course), coat = new CoatHistory(), trace: Weathering[] = [];
    standAt(course, state, 0, { x: 0, z: 2 });
    const tick = (controls: Partial<Controls>) => {
      stepGame(course, state, { ...idleControls(), ...controls });
      expect(coat.advance(state)).toBe(true);
      const committed = coat.sample();
      if (state.tick % drawEvery === 0) {
        for (const alpha of [0, 0.3, 0.9, 1, 0.2]) coat.sample(alpha);
      }
      expect(coat.sample()).toEqual(committed);
      trace.push(committed);
    };
    for (let i = 0; i < 120; i++) tick({});
    for (let i = 0; i < 2; i++) tick({ charge: true });
    for (let i = 0; i < 200 && state.bear.mode !== 'swim'; i++) tick({});
    expect(state.bear.mode).toBe('swim');
    expect(state.events.some(event => event.type === 'splash')).toBe(true);
    expect(coat.sample().line).toBe(1);
    expect(coat.sample().wet).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) tick({});
    expect(coat.sample().wet).toBe(1);
    for (let i = 0; i < 1200 && state.bear.mode !== 'ice' && !state.outcome; i++) tick({ moveZ: -1, climb: true });
    expect(state.bear.mode).toBe('ice');
    expect(trace.some(s => s.mode === 'climb')).toBe(true);
    const wet = coat.sample().wet;
    for (let i = 0; i < 120; i++) tick({});
    expect(coat.sample().wet).toBeLessThan(wet);
    const result = { trace, state };
    coat.reset();
    expect(coat.sample()).toEqual(dryCoat());
    return result;
  }
  expect(replay(5)).toEqual(replay(1));
});

test('landing powder is applied exactly once from simulation events, not inferred from pose', () => {
  const course = makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7.5), makeFloe(2, 0, 60)]);
  const state = createGame(course), coat = new CoatHistory();
  standAt(course, state, 0, { x: 0, z: 2 });
  for (let i = 0; i < 40; i++) {
    stepGame(course, state, { ...idleControls(), charge: true });
    expect(coat.advance(state)).toBe(true);
  }
  for (let i = 0; i < 200; i++) {
    stepGame(course, state, idleControls());
    expect(coat.advance(state)).toBe(true);
    if (state.events.some(event => event.type === 'land')) break;
  }
  expect(state.events.some(event => event.type === 'land')).toBe(true);
  expect(coat.sample().snow).toBeGreaterThan(0.4);
  const landed = coat.sample();
  expect(coat.advance(state)).toBe(false);
  expect(coat.sample()).toEqual(landed);
  stepGame(course, state, idleControls());
  expect(coat.advance(state)).toBe(true);
  expect(coat.sample().snow).toBeLessThan(landed.snow);
});

test('missing ticks do not fabricate contact history, and absent events do not deposit landing powder', () => {
  const state = createGame(makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7.5)]));
  const coat = new CoatHistory();
  state.tick = 2;
  expect(coat.advance(state)).toBe(false);
  expect(coat.sample()).toEqual(dryCoat());
  state.tick = 1;
  state.bear.mode = 'air';
  expect(coat.advance(state)).toBe(true);
  state.tick = 2;
  state.bear.mode = 'ice';
  expect(coat.advance(state)).toBe(true);
  expect(coat.sample().snow).toBe(0);
});

test('recovery at a nonzero tick retains wetness and continues strict tick admission', () => {
  const state = createGame(makeCourse([makeFloe(0, 0, 0), makeFloe(1, 0, 7.5)]));
  const original = new CoatHistory(), replacement = new CoatHistory();
  for (let tick = 1; tick <= 60; tick++) {
    state.tick = tick;
    state.bear.mode = tick < 40 ? 'swim' : 'ice';
    expect(original.advance(state)).toBe(true);
  }
  expect(original.sample().wet).toBeGreaterThan(0);
  const snapshot = original.snapshot();
  replacement.restore(snapshot);
  for (const alpha of [0, 0.2, 0.5, 1]) expect(replacement.sample(alpha)).toEqual(original.sample(alpha));
  snapshot.current.wet = 0;
  expect(replacement.sample().wet).toBeGreaterThan(0);
  expect(replacement.advance(state)).toBe(false);
  for (let tick = 61; tick <= 180; tick++) {
    state.tick = tick;
    expect(original.advance(state)).toBe(true);
    expect(replacement.advance(state)).toBe(true);
    expect(replacement.sample()).toEqual(original.sample());
  }
  replacement.reset();
  expect(replacement.sample()).toEqual(dryCoat());
});
