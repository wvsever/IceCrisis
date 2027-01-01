import { describe, expect, it } from 'vitest';
import { better, read, signed } from '../src/records.ts';
import { autopilot } from '../src/sim/driver.ts';
import { clockOf, COUNTDOWN, IDLE, newRun, PENALTY, RATE, step, timeOf, type Run } from '../src/sim/rally.ts';
import { EDGE, LAND, SHIP, stage as stageOf } from '../src/sim/stage.ts';

const stage = stageOf();
const drive = (ticks: number, r: Run = newRun(stage)) => { for (let n = 0; n < ticks && r.finish === null; n++) step(stage, r, autopilot(stage, r)); return r; };
describe('the stage', () => {
  it('lies on its land and is about five kilometres', () => { expect(stage.road.length).toBeGreaterThan(4800); expect(stage.road.length).toBeLessThan(5600); for (let s = 0; s < stage.road.length; s += 5) { const p = stage.road.pointAt(s); expect(p.x).toBeGreaterThan(LAND.x + 20); expect(p.x).toBeLessThan(LAND.x + LAND.w - 20); expect(p.z).toBeGreaterThan(LAND.z + 20); expect(p.z).toBeLessThan(LAND.z + LAND.h - 20); } });
  it('goes around the ship', () => { for (let s = 0; s < stage.road.length; s += 3) { const p = stage.road.pointAt(s); expect(Math.hypot(p.x - SHIP.x, p.z - SHIP.z)).toBeGreaterThan(40 + EDGE); } });
  it('has notes for its sharp bends, on the side to which they go', () => { expect(stage.notes.length).toBeGreaterThan(30); for (const n of stage.notes) if (n.kind === 'bend') expect(Math.sign(stage.road.bend((n.from + n.to) / 2))).toBe(n.way === 'right' ? 1 : -1); for (let s = 30; s < stage.road.length - 30; s += 2) if (Math.abs(stage.road.bend(s)) > 1 / 45) expect(stage.notes.some((n) => n.kind === 'bend' && n.from <= s + 4 && n.to >= s - 4)).toBe(true); });
});
describe('a run', () => {
  const whole = drive(RATE * 420);
  it('can be driven to the finish without leaving the road', () => { expect(whole.finish).not.toBeNull(); expect(whole.resets).toBe(0); expect(whole.splits).toHaveLength(2); expect(whole.splits[0]).toBeLessThan(whole.splits[1]!); expect(whole.splits[1]).toBeLessThan(whole.finish!); expect(whole.finish!).toBeGreaterThan(RATE * 180); expect(whole.finish!).toBeLessThan(RATE * 360); });
  it('is the same each time', () => { expect(JSON.stringify(drive(RATE * 60))).toBe(JSON.stringify(drive(RATE * 60))); });
  it('does not start before the clock', () => { const r = newRun(stage), { x, z } = r.car; for (let n = 0; n < COUNTDOWN; n++) step(stage, r, { ...IDLE, gas: 1 }); expect([r.tick, r.car.x, r.car.z]).toEqual([0, x, z]); expect(clockOf(r)).toBe(0); });
  it('adds time once for each time the button is pressed', () => { const r = drive(RATE * 20), t = r.tick, back = { ...IDLE, back: true }; step(stage, r, back); step(stage, r, back); expect(r.resets).toBe(1); expect(clockOf(r)).toBe(t + 2 + PENALTY); step(stage, r, IDLE); step(stage, r, back); expect(r.resets).toBe(2); });
  it('puts back a car that is lost', () => { const r = drive(RATE * 20), p = stage.road.pointAt(r.s, 45); r.car.x = p.x; r.car.z = p.z; for (let n = 0; n < 60 && !r.resets; n++) step(stage, r, IDLE); expect(r.resets).toBe(1); expect(stage.road.locate(r.car.x, r.car.z).far).toBeLessThan(1); });
  it('stops the car after the finish and keeps the time', () => { const r = structuredClone(whole), t = r.finish; for (let n = 0; n < RATE * 8; n++) step(stage, r, { ...IDLE, gas: 1 }); expect(r.finish).toBe(t); expect(Math.hypot(r.car.vx, r.car.vz)).toBeLessThan(0.5); });
});
describe('times', () => {
  it('are read as on a clock', () => { expect(timeOf(0)).toBe('0:00.00'); expect(timeOf(RATE * 127 + 21)).toBe('2:07.35'); expect(signed(-90, timeOf)).toBe('-0:01.50'); expect(signed(30, timeOf)).toBe('+0:00.50'); });
  it('are kept only when they are better', () => { expect(better({ finish: 10, splits: [] }, null)).toBe(true); expect(better({ finish: 10, splits: [] }, { finish: 9, splits: [] })).toBe(false); expect(better({ finish: null, splits: [] }, null)).toBe(false); });
  it('are not believed when they are broken', () => { expect(read('{"finish":9,"splits":[3,6]}', 2)).toEqual({ finish: 9, splits: [3, 6] }); for (const bad of [null, '', 'x', '{}', '{"finish":"9","splits":[3,6]}', '{"finish":9,"splits":[3]}', '{"finish":-1,"splits":[3,6]}']) expect(read(bad, 2)).toBeNull(); });
});
