import { describe, expect, it } from 'vitest';
import { harmed, RALLY_CAR } from '../../../arctic-engine/sim/car.ts';
import { autopilot } from '../src/sim/driver.ts';
import { braked, helped } from '../src/sim/help.ts';
import { atLevel, INTERMEDIATE, LEVELS, levelOf } from '../src/sim/levels.ts';
import { clockOf, IDLE, newRun, RATE, step } from '../src/sim/rally.ts';
import { stage as stageOf } from '../src/sim/stage.ts';
import { Copy, rulesOf, Tape } from '../src/sim/tape.ts';
import { persons } from './person.ts';

const made = stageOf('finnskogen'), [easy, usual, hard] = LEVELS.map((l) => atLevel(made, l)) as [typeof made, typeof made, typeof made];
/** Full gas into the trees beside the road: how broken the car is after the first hard blow, and the run. */
function crash(stage: typeof made) {
  const r = newRun(stage); r.tick = 0; const b = stage.solid.all.find((o) => o.kind === 'rock' && o.s > 200)!, c = r.car, d = Math.hypot(b.x - c.x, b.z - c.z); Object.assign(c, { x: b.x - ((b.x - c.x) / d) * 5, z: b.z - ((b.z - c.z) / d) * 5, yaw: Math.atan2(b.x - c.x, b.z - c.z) }); c.y = stage.ground.height(c.x, c.z) + RALLY_CAR.high; c.vx = Math.sin(c.yaw) * 16; c.vz = Math.cos(c.yaw) * 16; r.s = b.s;
  for (let n = 0; n < 60 && !c.harm.engine; n++) step(stage, r, IDLE); return r;
}
describe('the levels', () => {
  it('are found by name, and Intermediate for anything else', () => { for (const l of LEVELS) expect(levelOf(l.id)).toBe(l); for (const bad of [null, undefined, '', 'easy']) expect(levelOf(bad)).toBe(INTERMEDIATE); });
  it('leave Intermediate the stage as it was made', () => { expect(usual).toBe(made); expect(made.skill).toBe(INTERMEDIATE); });
  it('have rules of their own, so a ghost never drives with those of another', () => { expect(new Set([easy, usual, hard].map(rulesOf)).size).toBe(3); });
  it('add 2, 5 and 10 seconds for being put back', () => { expect([easy, usual, hard].map((s) => { const r = newRun(s); r.tick = 0; step(s, r, { ...IDLE, back: true }); return (clockOf(r) - r.tick) / RATE; })).toEqual([2, 5, 10]); });
  it('let the same blow break more at each level, and mend less', () => {
    const runs = [easy, usual, hard].map(crash), broken = runs.map((r) => r.car.harm.engine); expect(broken[0]).toBeGreaterThan(0); expect(broken[1]!).toBeGreaterThan(broken[0]!); expect(broken[2]!).toBeGreaterThan(broken[1]!);
    [easy, usual, hard].forEach((s, n) => { const r = newRun(s); r.tick = 0; harmed(r.car, 15, 0.6, 1.9); const { engine } = r.car.harm; step(s, r, { ...IDLE, back: true }); expect(r.car.harm.engine).toBeCloseTo(engine * [0, 0.5, 1][n]!, 6); });
  });
  it('help a beginner more and an expert not at all', () => {
    const wheel = [easy, usual, hard].map((s) => { const r = newRun(s); while (Math.abs(autopilot(s, r, 0.6).wheel) < 0.3 || r.tick < 300) step(s, r, autopilot(s, r, 0.6)); const keys = { ...IDLE, gas: 1 }, got = helped(s, r, keys); return Math.abs(got.wheel); });
    expect(wheel[0]!).toBeGreaterThan(wheel[1]!); expect(wheel[1]!).toBeGreaterThan(0); expect(wheel[2]).toBe(0);
  });
  it('give a run again from its tape', () => { for (const s of [easy, hard]) { const r = newRun(s), tape = new Tape(); for (let n = 0; n < 1500; n++) step(s, r, tape.add(autopilot(s, r, 0.9))); const copy = new Copy(s, tape); while (!copy.ended) copy.step(); expect(copy.run).toEqual(r); } });
  it('bring somebody with slow hands home at Beginner for a medal and without a scratch', () => {
    const d = persons(easy, { late: 0.3, brave: 0.55, wrong: 0.3, hand: 0.2, seed: 7919 }, { aid: (r, k) => braked(r, helped(easy, r, k)) }); expect(d.finished).toBe(true); expect([d.resets, d.hits]).toEqual([0, 0]); expect(d.time * RATE).toBeLessThan(easy.medals[2]);
  }, 30_000);
  it('ask for faster times at each level', () => { for (let n = 0; n < 3; n++) { expect(easy.medals[n]!).toBeGreaterThan(usual.medals[n]!); expect(usual.medals[n]!).toBeGreaterThan(hard.medals[n]!); } });
});
