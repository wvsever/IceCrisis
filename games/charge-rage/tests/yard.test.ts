import { expect, it } from 'vitest';
import { CHARGERS, DRIVE, driveAt, EGG, LEVEL, level, onDrive, PAVING, slope, startOf, yard as made } from '../src/sim/yard.ts';
import { COUNTDOWN, IDLE, newRun, RATE, step } from '../src/sim/run.ts';
import { speedOf } from '../../../arctic-engine/sim/car.ts';
import { CRATE, HELPERS, help, meal, POT, PACE, ROUND, TABLE } from '../src/sim/meal.ts';

const yard = made();
it('leaves room to drive: starts and chargers stand on the paving, clear of each other', () => {
  for (const [x, z] of CHARGERS) expect(yard.beyond(x, z)).toBeLessThan(0);
  for (let seed = 0; seed < 20; seed++) { const [x, z] = startOf(seed); for (const b of yard.solid.all) expect(Math.hypot(Math.max(0, Math.abs(x - b.x) - b.ax), Math.max(0, Math.abs(z - b.z) - b.az)) - b.r).toBeGreaterThan(3); }
});
it('falls from the gate to the far end, evenly, and everything stands on it', () => {
  expect(level(31, -5) - level(-31, -5)).toBeCloseTo(3.1); for (let x = -30; x <= 31; x++) for (let z = -24; z < 18; z += 3) { const at = yard.floor.at(x, z); expect(level(x, z)).toBeGreaterThan(level(x - 1, z) - 0.001); expect(Math.hypot(at.dx, at.dz)).toBeLessThan(0.2); expect(at.y).toBeGreaterThanOrEqual(level(x, z) - 1e-6); expect(at.y).toBeLessThan(level(x, z) + 0.12); }
  for (const b of yard.chargers) expect(b.top - level(b.x, b.z)).toBeCloseTo(1.45);
});
it('keeps the truck where it stands when nobody asks for anything, also on the slope', () => {
  for (const seed of [1, 2, 3, 4]) { const r = newRun(yard, seed), { x, z, yaw } = r.car; for (let n = 0; n < COUNTDOWN + 20 * RATE; n++) step(yard, r, IDLE); expect(Math.hypot(r.car.x - x, r.car.z - z)).toBeLessThan(0.02); expect(Math.abs(r.car.yaw - yaw)).toBeLessThan(0.02); expect(speedOf(r.car)).toBeLessThan(0.02); }
  // It rolls out after driving, comes to rest, and sets off again.
  const r = newRun(yard, 1); for (let n = 0; n < COUNTDOWN + 2 * RATE; n++) step(yard, r, { ...IDLE, gas: 0.5 }); expect(speedOf(r.car)).toBeGreaterThan(2); for (let n = 0; n < 15 * RATE; n++) step(yard, r, IDLE); expect(speedOf(r.car)).toBeLessThan(0.02); for (let n = 0; n < RATE; n++) step(yard, r, { ...IDLE, gas: 1 }); expect(speedOf(r.car)).toBeGreaterThan(1);
});
it('has a drive that leaves the paving, turns a quarter and goes down to the door of the garage', () => {
  const long = DRIVE.x - DRIVE.door + (DRIVE.r * Math.PI) / 2, [tx, tz] = driveAt(long), [bx, bz] = driveAt(0); expect(tz).toBeCloseTo(PAVING.z1, 0); expect(tx).toBeCloseTo(DRIVE.x + DRIVE.r); expect([bx, bz]).toEqual([DRIVE.door, DRIVE.z]);
  expect(slope(long)).toBeCloseTo(0); expect(slope(0)).toBeCloseTo(-DRIVE.deep); let was = yard.floor.height(tx, tz);
  for (let s = long - 0.1; s > 0; s -= 0.1) { const [x, z] = driveAt(s), y = yard.floor.height(x, z); expect(onDrive(x, z)!.s).toBeCloseTo(s, 5); expect(onDrive(x, z)!.w).toBeCloseTo(0, 5); expect(Math.abs(y - was)).toBeLessThan(0.05); expect(y).toBeLessThanOrEqual(was + 1e-6); was = y; } expect(was).toBeLessThan(LEVEL - 1.5);
});
it('serves one fish after another, without a jump and without walking through the furniture', () => {
  let was = meal(0), served = 0; expect(was.task).toBe('grill'); const seen = new Set<string>();
  for (let t = 1 / 60; t < ROUND * 3; t += 1 / 60) {
    const m = meal(t); expect(Math.hypot(m.x - was.x, m.z - was.z) * 60).toBeLessThan(PACE * 1.02); expect(Math.abs(Math.atan2(Math.sin(m.yaw - was.yaw), Math.cos(m.yaw - was.yaw)))).toBeLessThan(0.12); expect(Math.abs(m.up - was.up)).toBeLessThan(0.06);
    if (m.speed) expect(m.up).toBeLessThan(0.02);
    for (const o of [{ ...TABLE, wide: TABLE.wide / 2, deep: TABLE.deep / 2 }, { ...CRATE, wide: CRATE.wide / 2, deep: CRATE.deep / 2 }, { x: EGG[0], z: EGG[2], wide: 0.8, deep: 0.37 }, { ...POT, wide: POT.r, deep: POT.r }]) expect(Math.max(Math.abs(m.x - o.x) - o.wide, Math.abs(m.z - o.z) - o.deep)).toBeGreaterThan(0.45);
    for (const [x, z] of Object.values(HELPERS)) expect(Math.hypot(m.x - x, m.z - z)).toBeGreaterThan(1.5);
    for (const job of ['cut', 'stir'] as const) expect(Math.abs(help(job, t).up - help(job, t - 1 / 60).up)).toBeLessThan(0.06);
    if (m.served !== was.served && m.served) served++; seen.add(m.task + m.fish + m.holds); was = m;
  }
  expect(served).toBe(3); for (const s of ['fetchpawnull', 'prepareboardknife', 'prepareboardsalt', 'grillgrateslice', 'serveplatenull', 'walkmouthnull']) expect(seen).toContain(s);
});
