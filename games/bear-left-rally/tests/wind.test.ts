/** The side wind: the same for the same run, strong high over the sea, weak behind land, and only where a stage has it. */
import { describe, expect, it } from 'vitest';
import { ASPHALT, speedOf } from '../../../arctic-engine/sim/car.ts';
import { COURSES } from '../src/sim/courses.ts';
import { autopilot } from '../src/sim/driver.ts';
import { IDLE, newRun, RATE, step, type Run } from '../src/sim/rally.ts';
import { RAIL, stage as stageOf, type Stage } from '../src/sim/stage.ts';
import { Copy, rulesOf, Tape } from '../src/sim/tape.ts';
import { bareOf, gustAt, windAt } from '../src/sim/wind.ts';
import { liftOf } from '../src/view/windsock.ts';

const stage = stageOf('atlantic-road'), wind = stage.wind!, { road, bridges } = stage, [from, to] = bridges[2]!, still: Stage = { ...stage, wind: null }, onBridge = (r: Run) => bridges.some(([a, b]) => r.s > a && r.s < b);
/** A car on the highest bridge, so many ticks into the run. */
function sent(tick: number, speed: number) { const r = newRun(stage), s = from + 60, p = road.pointAt(s); r.tick = tick; r.s = s; Object.assign(r.car, { x: p.x, z: p.z, y: stage.ground.height(p.x, p.z) + 0.5, yaw: Math.atan2(p.tx, p.tz), vx: p.tx * speed, vz: p.tz * speed }); for (const w of r.car.wheels) w.spin = speed / 0.32; return r; }

describe('the side wind', () => {
  it('blows on Atlantic Road only', () => { for (const c of COURSES) expect('wind' in c, c.id).toBe(c.id === 'atlantic-road'); expect(stageOf('vallavik').wind).toBeNull(); expect(Math.hypot(wind.x, wind.z)).toBeCloseTo(1, 2); expect(wind.x).toBeGreaterThan(0.9); });
  it('is the same for the same run, and a tape meets it again', () => {
    const r = newRun(stage), tape = new Tape(); for (let n = 0; n < RATE * 40; n++) step(stage, r, tape.add(autopilot(stage, r, 0.8))); const copy = new Copy(stage, tape); while (!copy.ended) copy.step(); expect(copy.run).toEqual(r); expect(r.s).toBeGreaterThan(600);
    const calm = new Copy(still, tape); while (!calm.ended) calm.step(); expect(calm.run.car.x).not.toBe(r.car.x);
  });
  it('drops a ghost from before the wind, or of another one', () => { const now = rulesOf(stage); expect(rulesOf(stage)).toBe(now); expect(rulesOf(still)).not.toBe(now); expect(rulesOf({ ...stage, wind: { ...wind, gust: wind.gust + 0.5 } })).not.toBe(now); });
  it('is strongest high on the bridge and weak behind land', () => {
    let most = 0, least = 1; for (let s = 0; s < road.length; s += 10) { const b = wind.bare(s); expect(b).toBeGreaterThan(0); expect(b).toBeLessThanOrEqual(1); most = Math.max(most, b); least = Math.min(least, b); }
    expect(wind.bare((from + to) / 2)).toBeCloseTo(most, 2); expect(most).toBeGreaterThan(0.95); expect(least).toBeLessThan(0.15);
    const at = { x: 0, z: 0 }, hill = (x: number) => (x < -20 && x > -60 ? 15 : 0); expect(bareOf(wind, at, 5, hill)).toBeLessThan(0.3 * bareOf(wind, at, 5, () => 0));
  });
  it('comes in gusts that travel with it, without jumps', () => {
    let low = 0, high = 0, many = 0; for (let t = 0; t < 300; t += 0.1) { const g = gustAt(wind, 117, 165, t), next = gustAt(wind, 117, 165, t + 0.1); expect(g).toBeGreaterThanOrEqual(0); expect(g).toBeLessThanOrEqual(1); expect(Math.abs(next - g)).toBeLessThan(0.15); many++; if (g < 0.05) low++; if (g > 0.8) high++; expect(gustAt(wind, 117 - wind.x * 80, 165 - wind.z * 80, t)).toBeCloseTo(gustAt(wind, 117, 165, t + 5), 1); }
    expect(low / many).toBeGreaterThan(0.3); expect(high / many).toBeGreaterThan(0.08); expect(high / many).toBeLessThan(0.35);
  });
  it('pushes a car aside that nobody steers, with far less than its tyres can hold', () => {
    const moved = (tick: number) => { const a = sent(tick, 20), b = sent(tick, 20); for (let n = 0; n < RATE * 1.5; n++) { step(stage, a, { ...IDLE, gas: 0.3 }); step(still, b, { ...IDLE, gas: 0.3 }); } return (a.car.x - b.car.x) * wind.x + (a.car.z - b.car.z) * wind.z; }, all = Array.from({ length: 25 }, (_, n) => moved(1 + n * 60)); expect(Math.min(...all)).toBeGreaterThan(0.2); expect(Math.max(...all)).toBeGreaterThan(0.9); expect(Math.max(...all)).toBeLessThan(1.6);
    // The most it can ask of the tyres, at the highest speed of the car's own driver.
    let hardest = 0; for (let t = 0; t < 60; t += 0.5) { const r = sent(t * RATE, 42), v = { x: r.car.vx, z: r.car.vz }, calm = sent(t * RATE, 42); step(stage, r, IDLE); step(still, calm, IDLE); hardest = Math.max(hardest, Math.hypot(r.car.vx - calm.car.vx, r.car.vz - calm.car.vz) * RATE); expect(Math.hypot(v.x, v.z)).toBeCloseTo(42, 1); } expect(hardest).toBeGreaterThan(1.5); expect(hardest).toBeLessThan(0.3 * 9.81 * ASPHALT.grip);
  });
  it('does not move a car that stands on its brakes', () => { const r = sent(1, 0), { x, z } = r.car; for (let n = 0; n < RATE * 20; n++) step(stage, r, { ...IDLE, hand: true }); expect(Math.hypot(r.car.x - x, r.car.z - z)).toBeLessThan(0.5); expect(speedOf(r.car)).toBeLessThan(0.1); });
  it.each([0.6, 0.75, 0.9])('lets a driver who dares %s reach the finish, whenever the gusts come', (brave) => {
    for (const tick of [0, 420, 900, 1310]) { const r = newRun(stage); r.tick = tick; let off = 0; while (r.finish === null && r.tick < RATE * 400) { step(stage, r, autopilot(stage, r, brave)); expect(r.blow).toBeNull(); if (onBridge(r)) off = Math.max(off, Math.abs(r.side)); } expect(r.finish).not.toBeNull(); expect(r.resets).toBe(0); expect(off).toBeLessThan(RAIL - 0.88 - 0.5); }
  }, 30_000);
  it('shows in the windsocks', () => { expect(liftOf(windAt(wind, 0, 0, 1900, 3))).toBeLessThan(0.15); expect(liftOf(wind.calm)).toBeLessThan(0.45); expect(liftOf(wind.gust)).toBe(1); });
});
