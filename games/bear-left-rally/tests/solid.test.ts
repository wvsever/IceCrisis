import { describe, expect, it } from 'vitest';
import { COAST, drive as driveCar, harmed, newCar, PACKED, RALLY_CAR, speedOf, uprightOf } from '../../../arctic-engine/sim/car.ts';
import { autopilot } from '../src/sim/driver.ts';
import { DT, IDLE, LOST, newRun, PENALTY, RATE, step, type Run } from '../src/sim/rally.ts';
import { falls, Solid, strike, type Body, type Kind } from '../src/sim/solid.ts';
import { EDGE, SHIP, stage as stageOf } from '../src/sim/stage.ts';

const stage = stageOf(), level = { at: () => ({ y: 0, dx: 0, dz: 0 }) };
const one = (kind: Kind, x: number, z: number, r: number, ax = 0) => new Solid([{ id: 0, kind, x, z, ax, az: 0, r, top: 1.5, s: 0, side: 0, n: 0, way: 'left' } satisfies Body]);
/** Rolls into something for some seconds. */
function into(solid: Solid, speed: number, yaw = 0, seconds = 4) { const c = newCar(RALLY_CAR, level, 0, 0, yaw), down: number[] = []; c.vz = speed; if (!yaw) for (const w of c.wheels) w.spin = speed / RALLY_CAR.wheel.radius; let hard = 0, low = 1; for (let n = 0; n < seconds / DT; n++) { driveCar(RALLY_CAR, c, COAST, level, () => PACKED, DT); hard = Math.max(hard, strike(solid, c, down)?.hard ?? 0); low = Math.min(low, uprightOf(c)); } return { c, down, hard, low }; }

describe('what stands beside the road', () => {
  it('leaves the whole road free', () => { expect(stage.solid.all.filter((b) => b.kind === 'ice').length).toBeGreaterThan(80); stage.solid.all.forEach((b, n) => { expect(b.id).toBe(n); for (const t of [-1, 0, 1]) expect(stage.road.locate(b.x + b.ax * t, b.z + b.az * t).far - b.r).toBeGreaterThan(EDGE + 0.5); }); });
  it('is found from every place where a car can touch it', () => { for (const b of stage.solid.all) for (let a = 0; a < 6.28; a += 0.5) { const far = b.r + Math.hypot(b.ax, b.az) + 2.1; expect(stage.solid.near(b.x + Math.cos(a) * far, b.z + Math.sin(a) * far)).toContain(b); } });
  // The ship is 104 m long and 21 m wide. A car is put back long before it gets there, so the ship needs no body.
  it('does not include the ship, which nobody can reach', () => { expect(stage.road.locate(SHIP.x, SHIP.z).far).toBeGreaterThan(LOST + 52 + 2); });
});
describe('a car that hits something', () => {
  it('stops at a heap of ice, and is never the same again', () => { const { c, hard } = into(one('ice', 0, 12, 1.4), 25); expect(hard).toBeGreaterThan(20); expect(c.z).toBeLessThan(12 - 1.4 - 1.9); expect(c.harm.engine).toBeGreaterThan(0.4); });
  it('glances off when it only touches it', () => { const { c, hard } = into(one('ice', 2.2, 12, 1.4), 25, 0, 1); expect(hard).toBeLessThan(6); expect(c.z).toBeGreaterThan(15); expect(c.harm.engine).toBeLessThan(0.1); });
  it('is thrown the same way on the left as on the right', () => { const a = into(one('ice', 1.6, 12, 1.4), 22).c, b = into(one('ice', -1.6, 12, 1.4), 22).c; expect(a.x).toBeCloseTo(-b.x, 6); expect(a.yaw).toBeCloseTo(-b.yaw, 6); expect(a.harm.bent).toBeCloseTo(-b.harm.bent, 6); });
  it('trips over ice when its tail is out', () => { expect(into(one('ice', 0.8, 12, 1.4), 20, 0.9).low).toBeLessThan(0.3); });
  it('drives through poles, signs and cloths, which then lie down', () => { for (const kind of ['pole', 'arrow', 'cloth'] as const) { const { c, down, hard } = into(one(kind, 0.4, 12, 0.06, kind === 'cloth' ? 2.5 : 0), 25, 0, 1); expect(down).toEqual([0]); expect(falls({ kind } as Body)).toBe(true); expect(hard).toBeLessThan(5); expect(speedOf(c)).toBeGreaterThan(21); } });
  it('never ends up inside', () => { for (const speed of [3, 12, 30, 50]) for (const x of [0, 0.7, 1.9]) { const { c } = into(one('ice', x, 12, 1.4), speed); const dx = x - c.x, dz = 12 - c.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw), r = dz * s - dx * k, f = dx * s + dz * k; expect(Math.hypot(Math.max(0, Math.abs(r) - 0.88), Math.max(0, f - 1.98, -1.93 - f))).toBeGreaterThan(1.3); } });
});
describe('a run with consequences', () => {
  const whole = (r: Run) => { for (let n = 0; n < RATE * 500 && r.finish === null; n++) step(stage, r, autopilot(stage, r)); return r; };
  it('is clean when it is driven well, and slower with a broken engine', () => { const fit = whole(newRun(stage)), hurt = newRun(stage); harmed(hurt.car, 30, 0, 1.9); whole(hurt); expect(fit.down).toEqual([]); expect(fit.car.harm.engine).toBe(0); expect(hurt.finish!).toBeGreaterThan(fit.finish! + 5 * RATE); }, 30_000);
  it('puts a car that lies on its roof back on its wheels, with half of the damage mended', () => { const r = newRun(stage); for (let n = 0; n < RATE * 8; n++) step(stage, r, autopilot(stage, r)); harmed(r.car, 12, 0.6, 1.9); const { harm } = structuredClone(r.car); Object.assign(r.car, { roll: Math.PI, y: r.car.y + 0.4, vx: 0, vz: 0 }); for (let n = 0; n < RATE * 6 && !r.resets; n++) step(stage, r, IDLE); expect(r.resets).toBe(1); expect(r.added).toBe(PENALTY); expect(uprightOf(r.car)).toBeGreaterThan(0.95); expect(r.car.harm.engine).toBeGreaterThanOrEqual(harm.engine / 2); expect(r.car.harm.engine).toBeLessThan(harm.engine); });
});
