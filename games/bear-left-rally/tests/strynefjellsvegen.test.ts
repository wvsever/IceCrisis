/** Gamle Strynefjellsvegen: that it is the road that was measured, that its gravel lets go where it lies loose, and that its guard stones and lakes are where they are seen. */
import { describe, expect, it } from 'vitest';
import { FIRM, HALF, HEATH, looseAt, STONES } from '../src/sim/gravel.ts';
import { IDLE, newRun, RATE, step } from '../src/sim/rally.ts';
import { stage as stageOf } from '../src/sim/stage.ts';
import { straight } from '../src/sim/survey.ts';
import { ATTRIBUTION, GUARDS, heightOf, HEIGHTS, LAKES, LAND, MOUNTAINS, POINTS, SQUARE, waterAt } from '../src/sim/strynefjellsvegen.ts';
import { ASPHALT, LOOSE, PACKED } from '../../../arctic-engine/sim/car.ts';

const stage = stageOf('strynefjellsvegen'), { road, ground, bed, level, solid } = stage, all = (every: number) => Array.from({ length: Math.floor(road.length / every) }, (_, n) => n * every), rows = solid.all.filter((b) => b.kind === 'guard');
/** A car at a place, heading so far to the right of the road, at a speed. */
function sent(s: number, turn: number, speed: number, side = 0) { const r = newRun(stage), p = road.pointAt(s, side), yaw = Math.atan2(p.tx, p.tz) - turn; r.tick = 1; r.s = s; Object.assign(r.car, { x: p.x, z: p.z, y: ground.height(p.x, p.z) + 0.5, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed }); return r; }

describe('the real Gamle Strynefjellsvegen', () => {
  it('names where its numbers come from', () => { expect(ATTRIBUTION).toContain('Kartverket'); expect(ATTRIBUTION).toContain('Statens vegvesen'); expect(stage.credit).toBe(ATTRIBUTION); });
  it('keeps to the measured line and its heights, high on the mountain', () => { expect(road.length).toBeGreaterThan(4750); expect(road.length).toBeLessThan(4880); POINTS.forEach(([x, z], n) => { expect(road.locate(x, z).far).toBeLessThan(0.4); if (n % 20 === 0) expect(Math.abs(level(n * 5 * (road.length / ((POINTS.length - 1) * 5))) - HEIGHTS[n]!)).toBeLessThan(0.6); }); expect(Math.min(...HEIGHTS) + 800).toBeGreaterThan(1110); expect(Math.max(...HEIGHTS) + 800).toBeLessThan(1145); });
  it('lies on the mountains around at its border, without a step', () => { for (let u = 0; u <= 1; u += 0.01) for (const [x, z] of [[LAND.x + u * LAND.w, LAND.z], [LAND.x + u * LAND.w, LAND.z + LAND.h], [LAND.x, LAND.z + u * LAND.h], [LAND.x + LAND.w, LAND.z + u * LAND.h]] as const) expect(heightOf(x, z)).toBeCloseTo(straight(MOUNTAINS, x, z), 3); });
  it('has stones along every row of the register, and none on the road', () => {
    for (const [from, to, way] of GUARDS) for (let s = Math.max(from, 12); s < to - 1; s += 4) { const p = road.pointAt(s, way * (stage.edge + 0.4)); expect(rows.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 3.4), `${s} m`).toBe(true); }
    for (const b of rows) expect(road.locate(b.x, b.z).far - b.r).toBeGreaterThan(HALF + 0.4);
  });
  it('stands dry beside its lakes', () => { expect(LAKES.length).toBeGreaterThan(10); for (const s of all(5)) { const p = road.pointAt(s); expect(stage.water(p.x, p.z)).toBeLessThan(ground.height(p.x, p.z) - 0.2); } });
});
describe('gravel', () => {
  it('holds less than asphalt, and least where the stones lie loose', () => { expect(FIRM.grip).toBeLessThan(ASPHALT.grip); expect(STONES.grip).toBeLessThan(FIRM.grip); expect(FIRM.grip).toBeLessThan(PACKED.grip); expect(STONES.grip).toBeLessThan(LOOSE.grip); expect(STONES.peak).toBeGreaterThan(FIRM.peak); expect(STONES.drag).toBeGreaterThan(FIRM.drag); });
  it('is firm in the lines of the wheels and loose between them and at the edges', () => { let lines = 0, middle = 0, edges = 0, n = 0; for (let s = 0; s < 4000; s += 3, n++) { let least = 1; for (let side = -2.9; side < 2.9; side += 0.1) { const v = looseAt(s, side, 0); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); least = Math.min(least, v); } lines += least; middle += looseAt(s, 0, 0); edges += looseAt(s, 2.8, 0); } expect(lines / n).toBeLessThan(0.25); expect(middle / n).toBeGreaterThan(lines / n + 0.1); expect(edges / n).toBeGreaterThan(0.85); });
  it('lies all along the road, and the picture asks the same numbers as the tyres', () => { for (const s of all(11)) for (const side of [-2.4, -0.8, 0, 0.8, 2.4]) { const p = road.pointAt(s, side), loose = stage.gravel!(p.x, p.z), { grip } = stage.surface(p.x, p.z); expect(grip).toBeCloseTo(FIRM.grip + (STONES.grip - FIRM.grip) * loose, 5); expect(stage.ice(p.x, p.z)).toBe(0); } });
  it('gives way to heath beside the road', () => { const p = road.pointAt(1000, 9); expect(stage.surface(p.x, p.z).grip).toBeLessThanOrEqual(HEATH.grip); });
  it('brakes a car from 72 km/h in some seconds', () => { const s = road.length / 2, r = sent(s, 0, 20); let n = 0; while (Math.hypot(r.car.vx, r.car.vz) > 1 && n++ < RATE * 20) step(stage, r, { ...IDLE, brake: 1 }); expect(n / RATE).toBeGreaterThan(20 / (ASPHALT.grip * 9.81)); expect(n / RATE).toBeLessThan(6); });
  it('is on this stage alone', () => { expect(stageOf('frozen-fjord').gravel).toBeNull(); expect(stageOf('atlantic-road').gravel).toBeNull(); }, 30_000);
});
describe('what is beside the gravel', () => {
  it('a guard stone stops a car', () => { const b = rows.find((o) => o.s > 2080 && o.s < 2160)!, r = sent(b.s - 9, 0, 0), dx = b.x - r.car.x, dz = b.z - r.car.z, l = Math.hypot(dx, dz); Object.assign(r.car, { yaw: Math.atan2(dx, dz), vx: (dx / l) * 14, vz: (dz / l) * 14 }); let most = 0; for (let n = 0; n < RATE * 1.5; n++) { step(stage, r, IDLE); most = Math.max(most, Math.hypot(r.car.x - (b.x - dx), r.car.z - (b.z - dz))); } expect(r.car.harm.body).toBeGreaterThan(0.05); expect(most).toBeLessThan(l + 1.5); });
  it('a car that gets into a lake sinks and is put back', () => {
    const first = LAKES.reduce((a, b) => (b.rows.length > a.rows.length ? b : a)); let deep = { x: 0, z: 0, d: 0 }; for (const [j, i0, i1] of first.rows) for (let i = i0!; i < i1!; i++) { const x = LAND.x + (i + 0.5) * SQUARE, z = LAND.z + (j! + 0.5) * SQUARE, d = waterAt(x, z) - bed.height(x, z); if (d > deep.d && road.locate(x, z).far < 80) deep = { x, z, d }; }
    expect(deep.d).toBeGreaterThan(0.8); const r = newRun(stage); r.tick = 1; r.s = road.locate(deep.x, deep.z).s; Object.assign(r.car, { x: deep.x, z: deep.z, y: waterAt(deep.x, deep.z) + 1, vx: 0, vz: 0 }); for (let n = 0; n < RATE * 6 && !r.resets; n++) step(stage, r, IDLE); expect(r.resets).toBe(1);
  });
});
