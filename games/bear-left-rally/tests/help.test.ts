import { expect, test } from 'vitest';
import { braked, helped } from '../src/sim/help.ts';
import { IDLE, newRun, step } from '../src/sim/rally.ts';
import { stage } from '../src/sim/stage.ts';
import { persons } from './person.ts';
const SLOW = { late: 0.3, brave: 0.55, wrong: 0.3, hand: 0.2, seed: 7919 };
test('somebody with slow hands and a keyboard comes home, and with help has fewer troubles', () => {
  const trouble = [false, true].map((help) => ['ornevegen', 'frozen-fjord'].map((id) => { const s = stage(id as 'ornevegen'), d = persons(s, SLOW, { aid: (r, k) => braked(r, help ? helped(s, r, k) : k) }); expect(d.finished).toBe(true); return d.resets * 5 + d.hits + d.off; }).reduce((a, b) => a + b));
  expect(trouble[1]).toBeLessThan(trouble[0]! * 0.6);
}, 60_000);
test('the help leaves the handbrake, the reverse and a wheel against it alone', () => {
  const s = stage('mjosa'), r = newRun(s); for (let n = 0; n < 400; n++) step(s, r, { ...IDLE, gas: 1 }); for (const keys of [{ ...IDLE, gas: 1, wheel: -1 }, { ...IDLE, gas: 1, wheel: 1 }]) expect(Math.abs(helped(s, r, keys).wheel)).toBe(1); expect(helped(s, r, { ...IDLE, hand: true, gas: 1 })).toEqual({ ...IDLE, hand: true, gas: 1 });
});
test('a car that pushes without getting anywhere is put back after three seconds', () => {
  const s = stage('mjosa'), r = newRun(s); for (let n = 0; n < 200; n++) step(s, r, IDLE); let n = 0; while (!r.resets && n++ < 400) { r.car.vx = r.car.vz = 0; step(s, r, { ...IDLE, gas: 1 }); } expect(r.resets).toBe(1); expect(n).toBeGreaterThan(170); expect(n).toBeLessThan(200);
});
test('the gearbox makes up its mind: hardly ever two changes within a second', () => {
  const s = stage('trollstigen'); let gear = 1, last = -999, changes = 0, nervous = 0; persons(s, SLOW, { seconds: 120, aid: (r, k) => { if (r.tick > 0 && r.car.gear !== gear) { changes++; if (r.tick - last < 60) nervous++; last = r.tick; gear = r.car.gear; } return braked(r, helped(s, r, k)); } }); expect(changes).toBeGreaterThan(5); expect(nervous).toBeLessThan(12);
}, 30_000);
