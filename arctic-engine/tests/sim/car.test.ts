import { describe, expect, it } from 'vitest';
import { aheadOf, COAST, DEEP, drive, harmed, ICE, LOOSE, newCar, PACKED, RALLY_CAR, slideOf, speedOf, uprightOf, wheelAt, type Car, type Controls, type Surface } from '../../sim/car.ts';

const DT = 1 / 60, level = { at: () => ({ y: 0, dx: 0, dz: 0 }) };
const go = (c: Car, seconds: number, keys: Partial<Controls>, on: Surface = PACKED, ground: { at(x: number, z: number): { y: number; dx: number; dz: number } } = level) => { for (let n = 0; n < seconds * 60; n++) drive(RALLY_CAR, c, { ...COAST, ...keys }, ground, () => on, DT); return c; };
const car = (speed = 0) => { const c = go(newCar(RALLY_CAR, level, 0, 0, 0), 1, {}); c.vz = speed; for (const w of c.wheels) w.spin = speed / RALLY_CAR.wheel.radius; return c; };
describe('car', () => {
  it('stands still on level ground, with its weight on four wheels', () => { const c = car(); expect(speedOf(c)).toBeLessThan(0.01); expect(c.wheels.reduce((n, w) => n + w.load, 0)).toBeCloseTo(RALLY_CAR.mass * 9.81, -2); });
  it('is faster on packed snow than on loose snow or ice, and stuck in deep snow', () => { const v = (on: Surface) => aheadOf(go(car(), 6, { gas: 1 }, on)); const packed = v(PACKED); expect(packed).toBeGreaterThan(25); expect(v(LOOSE)).toBeLessThan(packed); expect(v(ICE)).toBeLessThan(packed); expect(v(DEEP)).toBeLessThan(9); });
  it('steers to the side that is asked', () => { const right = go(car(15), 1, { wheel: 0.4, gas: 0.3 }), left = go(car(15), 1, { wheel: -0.4, gas: 0.3 }); expect(right.x).toBeLessThan(-0.5); expect(right.yaw).toBeLessThan(0); expect(left.x).toBeCloseTo(-right.x, 3); });
  it('needs more room to stop on ice', () => { const room = (on: Surface) => { const c = car(25); for (let n = 0; n < 1200 && speedOf(c) > 0.3; n++) drive(RALLY_CAR, c, { ...COAST, brake: 1 }, level, () => on, DT); return c.z; }; const packed = room(PACKED); expect(packed).toBeGreaterThan(30); expect(packed).toBeLessThan(75); expect(room(ICE)).toBeGreaterThan(packed * 1.3); });
  it('goes sideways on the handbrake', () => { const c = go(car(20), 1, { wheel: 1, hand: true }); expect(Math.abs(slideOf(c))).toBeGreaterThan(0.35); });
  it('goes backwards when the brake is held, and forwards again', () => { const c = go(car(), 3, { brake: 1 }); expect(aheadOf(c)).toBeLessThan(-2); expect(c.gear).toBe(-1); go(c, 4, { gas: 1 }); expect(aheadOf(c)).toBeGreaterThan(3); });
  it('flies off an edge, lands and settles', () => { const edge = { at: (_: number, z: number) => ({ y: z < 20 ? 1.5 : 0, dx: 0, dz: 0 }) }, c = newCar(RALLY_CAR, edge, 0, 0, 0); go(c, 0.5, {}, PACKED, edge); c.vz = 22; for (const w of c.wheels) w.spin = 22 / RALLY_CAR.wheel.radius; let air = 0, hit = 0; for (let n = 0; n < 240; n++) { drive(RALLY_CAR, c, COAST, edge, () => PACKED, DT); air = Math.max(air, c.air); hit = Math.max(hit, c.hit); } expect(air).toBeGreaterThan(0.2); expect(hit).toBeGreaterThan(2); expect(Math.abs(c.vy)).toBeLessThan(0.1); expect(Math.abs(c.roll) + Math.abs(c.pitch)).toBeLessThan(0.05); });
  it('does the same twice', () => { const run = () => { const c = car(10); for (let n = 0; n < 600; n++) drive(RALLY_CAR, c, { gas: n % 90 < 60 ? 1 : 0, brake: n % 90 > 80 ? 1 : 0, wheel: Math.sin(n / 20), hand: n % 200 > 190 }, level, () => PACKED, DT); return JSON.stringify(c); }; expect(run()).toBe(run()); });
  it('has its left wheels first', () => { const c = car(); expect(wheelAt(RALLY_CAR, c, 0).x).toBeGreaterThan(0); expect(wheelAt(RALLY_CAR, c, 1).x).toBeLessThan(0); expect(wheelAt(RALLY_CAR, c, 0).z).toBeGreaterThan(wheelAt(RALLY_CAR, c, 2).z); });
  it('comes down on its wheels after a small push, and on its roof after a large one at speed', () => {
    const push = (wr: number, side: number) => { const c = car(12); c.vx = -side; c.wr = wr; let bang = 0; for (let n = 0; n < 420; n++) { drive(RALLY_CAR, c, COAST, level, () => PACKED, DT); bang = Math.max(bang, c.bang); } return { c, bang }; };
    const small = push(3, 0); expect(uprightOf(small.c)).toBeGreaterThan(0.99); expect(small.bang).toBe(0);
    const large = push(4, 8); expect(uprightOf(large.c)).toBeLessThan(-0.7); expect(speedOf(large.c)).toBeLessThan(0.3); expect(large.c.y).toBeGreaterThan(0.4); expect(large.c.y).toBeLessThan(1); expect(large.bang).toBeGreaterThan(1);
  });
  it('stays on its wheels in any slide on level ground', () => { for (const side of [5, 15, 25]) for (const on of [PACKED, LOOSE, DEEP]) { const c = car(15); c.vx = -side; go(c, 4, { wheel: 1 }, on); expect(uprightOf(c)).toBeGreaterThan(0.9); } });
  it('loses power and pulls to one side when its nose was struck, and only looks worse from behind', () => {
    const fit = car(), hurt = car(), rear = car(); harmed(hurt, 12, -0.7, 1.9); harmed(rear, 12, 0, -1.9); expect(rear.harm.engine).toBe(0); expect(rear.harm.bent).toBe(0); expect(rear.harm.body).toBeGreaterThan(0); expect(hurt.harm.bent).toBeGreaterThan(0);
    go(fit, 6, { gas: 1 }); go(hurt, 6, { gas: 1 }); expect(speedOf(hurt)).toBeLessThan(speedOf(fit) * 0.96); expect(hurt.x).toBeLessThan(-0.5); for (let n = 0; n < 40; n++) harmed(hurt, 30, 0.7, 1.9); expect(hurt.harm.engine).toBeLessThan(0.7); expect(hurt.harm.bent).toBeGreaterThan(-0.05);
  });
});
