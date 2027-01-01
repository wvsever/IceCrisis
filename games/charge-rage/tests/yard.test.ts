import { expect, it } from 'vitest';
import { CHARGERS, DRIVE, driveAt, EGG, LEVEL, onDrive, PAVING, slope, startOf, yard as made } from '../src/sim/yard.ts';
import { CRATE, meal, PACE, ROUND, TABLE } from '../src/sim/meal.ts';

const yard = made();
it('leaves room to drive: starts and chargers stand on the paving, clear of each other', () => {
  for (const [x, z] of CHARGERS) expect(yard.beyond(x, z)).toBeLessThan(0);
  for (let seed = 0; seed < 20; seed++) { const [x, z] = startOf(seed); for (const b of yard.solid.all) expect(Math.hypot(Math.max(0, Math.abs(x - b.x) - b.ax), Math.max(0, Math.abs(z - b.z) - b.az)) - b.r).toBeGreaterThan(3); }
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
    for (const o of [{ ...TABLE, wide: TABLE.wide / 2, deep: TABLE.deep / 2 }, { ...CRATE, wide: CRATE.wide / 2, deep: CRATE.deep / 2 }, { x: EGG[0], z: EGG[2], wide: 0.8, deep: 0.37 }]) expect(Math.max(Math.abs(m.x - o.x) - o.wide, Math.abs(m.z - o.z) - o.deep)).toBeGreaterThan(0.45);
    if (m.served !== was.served && m.served) served++; seen.add(m.task + m.fish + m.holds); was = m;
  }
  expect(served).toBe(3); for (const s of ['fetchpawnull', 'prepareboardknife', 'prepareboardsalt', 'grillgrateslice', 'serveplatenull', 'walkmouthnull']) expect(seen).toContain(s);
});
