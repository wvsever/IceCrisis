import { describe, expect, it } from 'vitest';
import { drive, newCar, PACKED, PICKUP, slideOf, speedOf, type Car } from '../../sim/car.ts';
import { Solid, strike, type Body } from '../../sim/solid.ts';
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
