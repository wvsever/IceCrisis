import { describe, expect, it } from 'vitest';
import { COAST, drive, newCar, PACKED, PICKUP, RALLY_CAR, slideOf, speedOf, type Car } from '../../sim/car.ts';
import { join, Solid, strike, type Body } from '../../sim/solid.ts';
import { Wheel } from '../../input/wheel.ts';

const flat = { at: () => ({ y: 0, dx: 0, dz: 0 }), height: () => 0 }, post: Body = { id: 4, x: 0, z: 8, ax: 0, az: 0, r: 0.2, top: 3 }, wall: Body = { id: 5, x: 0, z: 8, ax: 6, az: 0, r: 0.4, top: 3 };
const going = (speed: number): Car => { const c = newCar(PICKUP, flat as never, 0, 0, 0); c.vz = speed; for (const w of c.wheels) w.spin = speed / PICKUP.wheel.radius; return c; };
describe('what stands still', () => {
  it('stops a car, and throws it back a little', () => { const c = going(10), solid = new Solid([wall], 3.1); let hard = 0; for (let n = 0; n < 90; n++) { c.z += c.vz / 60; hard = Math.max(hard, strike(solid, PICKUP, c, [])?.hard ?? 0); } expect(hard).toBeGreaterThan(5); expect(c.vz).toBeLessThan(0.1); expect(c.z + PICKUP.body.nose).toBeLessThan(8); });
  it('falls over when the game says so, once, and costs little speed', () => { const c = going(10), solid = new Solid([post], 3.1), down: number[] = []; let blows = 0; for (let n = 0; n < 90; n++) { c.z += c.vz / 60; if (strike(solid, PICKUP, c, down, () => [0.05, 0.1])) blows++; } expect(blows).toBe(1); expect(down).toEqual([4]); expect(c.vz).toBeCloseTo(9.5); });
  it('turns a car that hits it with a corner', () => { const c = going(8), solid = new Solid([{ ...post, x: 0.8 }], 3.1); for (let n = 0; n < 60 && !c.wy; n++) { c.z += c.vz / 60; strike(solid, PICKUP, c, []); } expect(Math.abs(c.wy)).toBeGreaterThan(0.3); });
});
it('holds a donut with the gas and the wheel, both ways, and drives straight without the wheel', () => {
  for (const wheel of [1, -1, 0]) {
    const c = going(6); let round = 0, was = 0; for (let n = 0; n < 900; n++) { drive(PICKUP, c, { gas: 1, brake: 0, wheel, hand: false }, flat as never, () => PACKED, 1 / 60); const h = Math.atan2(c.vx, c.vz); round += Math.atan2(Math.sin(h - was), Math.cos(h - was)); was = h; }
    if (wheel) { expect(Math.abs(round) / (2 * Math.PI)).toBeGreaterThan(2); expect(Math.abs(slideOf(c))).toBeGreaterThan(0.3); expect(speedOf(c)).toBeLessThan(9); } else { expect(Math.abs(round)).toBeLessThan(0.05); expect(speedOf(c)).toBeGreaterThan(9); }
  }
});
it('turns the wheel in a moment, and lets go twice as fast', () => { const w = new Wheel(), time = (want: number) => { let n = 0; while (w.at !== want && n < 99) { w.step(want, 1 / 60); n++; } return n; }, out = time(1), back = time(0); expect(out).toBeGreaterThan(12); expect(out).toBeLessThan(20); expect(back).toBeGreaterThan(5); expect(back).toBeLessThan(10); });
describe('a wall of many pieces', () => {
  const wall = (side: number) => join(Array.from({ length: 30 }, (_, id): Body => ({ id, x: side * 3, z: id * 4, ax: 0, az: 2, r: 0.2, top: 1.5 })), () => true), level = { at: () => ({ y: 0, dx: 0, dz: 0 }), height: () => 0 };
  it('knows where it goes on', () => { const all = wall(1); expect(all[0]!.joined).toEqual([false, true]); expect(all[5]!.joined).toEqual([true, true]); expect(all[29]!.joined).toEqual([true, false]); });
  it('lets a car slide along it, and never through it', () => { for (const side of [-1, 1]) for (const angle of [0.1, 0.25, 0.5]) for (const from of [4, 5.3, 6.9]) {
    const c = newCar(RALLY_CAR, level as never, 0, from, 0), solid = new Solid(wall(side)), down: number[] = []; c.yaw = Math.atan2(side * Math.sin(angle), Math.cos(angle)); c.vx = Math.sin(c.yaw) * 20; c.vz = Math.cos(c.yaw) * 20; for (const w of c.wheels) w.spin = 20 / RALLY_CAR.wheel.radius;
    for (let n = 0; n < 120; n++) { drive(RALLY_CAR, c, { ...COAST, gas: 0.5 }, level as never, () => PACKED, 1 / 60); strike(solid, RALLY_CAR, c, down); expect(c.x * side).toBeLessThan(3); } expect(speedOf(c)).toBeGreaterThan(12); expect(c.z).toBeGreaterThan(from + 20);
  } });
  it('holds a car that drives straight into it, wherever two pieces meet', () => { for (let from = 20; from < 28; from += 0.25) { const c = newCar(RALLY_CAR, level as never, -4, from, Math.PI / 2), solid = new Solid(wall(1)); c.vx = 30; for (const w of c.wheels) w.spin = 30 / RALLY_CAR.wheel.radius; for (let n = 0; n < 60; n++) { drive(RALLY_CAR, c, { ...COAST, gas: 1 }, level as never, () => PACKED, 1 / 60); strike(solid, RALLY_CAR, c, []); expect(c.x).toBeLessThan(2.4); } } });
});
