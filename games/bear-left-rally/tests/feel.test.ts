/** The numbers of docs/feel.md: how the car has to answer to somebody with a keyboard. */
import { describe, expect, it } from 'vitest';
import { aheadOf, COAST, drive, ICE, LOOSE, newCar, PACKED, RALLY_CAR, slideOf, speedOf, type Car, type Controls, type Surface } from '../../../arctic-engine/sim/car.ts';
import { DT } from '../src/sim/rally.ts';
import { Wheel } from '../../../arctic-engine/input/wheel.ts';

const level = { at: () => ({ y: 0, dx: 0, dz: 0 }) }, DEG = 180 / Math.PI, KMH = 1 / 3.6;
/** A car that already goes straight ahead at a speed, in the gear for it. */
function at(speed: number) { const c = newCar(RALLY_CAR, level, 0, 0, 0); c.vz = speed; for (const w of c.wheels) w.spin = speed / RALLY_CAR.wheel.radius; while (c.gear < 5 && w(c) > RALLY_CAR.redline * 0.9) c.gear++; return c; }
const w = (c: Car) => (speedOf(c) / RALLY_CAR.wheel.radius) * RALLY_CAR.gears[c.gear - 1]! * RALLY_CAR.final * (30 / Math.PI);
const go = (c: Car, on: Surface, seconds: number, keys: (t: number, c: Car) => Partial<Controls>) => { for (let n = 0; n < seconds / DT; n++) drive(RALLY_CAR, c, { ...COAST, ...keys(n * DT, c) }, level, () => on, DT); return c; };
/** Somebody who wants to keep a speed. */
const hold = (v: number) => (c: Car) => Math.max(0, Math.min(1, (v - speedOf(c)) * 0.5 + 0.25));

describe('the car in the hands', () => {
  it('reaches 100 km/h in 4.5 to 5.5 s on packed snow and stops from it within 50 to 62 m', () => { const c = at(0); let t = 0; while (aheadOf(c) < 100 * KMH && t < 20) { go(c, PACKED, DT, () => ({ gas: 1 })); t += DT; } expect(t).toBeGreaterThan(4.5); expect(t).toBeLessThan(5.5); const b = at(100 * KMH); while (speedOf(b) > 0.5) go(b, PACKED, DT, () => ({ brake: 1 })); expect(b.z).toBeGreaterThan(50); expect(b.z).toBeLessThan(62); });
  it.each([[15, PACKED, 0.66], [30, PACKED, 0.7], [40, PACKED, 0.7], [15, LOOSE, 0.45], [30, LOOSE, 0.42]])('holds the most grip with the key held at %d m/s, without swinging', (speed, on, least) => {
    const c = at(speed), wheel = new Wheel(), gas = hold(speed), yaw: number[] = []; go(c, on, 2, () => ({ wheel: wheel.step(1, DT), gas: gas(c) })); const from = Math.atan2(c.vx, c.vz); let turned = 0, was = from;
    go(c, on, 2, () => { const now = Math.atan2(c.vx, c.vz); turned += Math.atan2(Math.sin(now - was), Math.cos(now - was)); was = now; yaw.push(-c.wy * DEG); return { wheel: wheel.step(1, DT), gas: gas(c) }; });
    expect((Math.abs(turned) / 2) * speedOf(c) / 9.81).toBeGreaterThan(least); expect(Math.max(...yaw) - Math.min(...yaw)).toBeLessThan(6);
  });
  it('answers to a key within 0.4 s', () => { for (const speed of [12, 20, 30, 40]) { const c = at(speed), wheel = new Wheel(), yaw: number[] = []; go(c, PACKED, 1.2, () => { yaw.push(-c.wy); return { wheel: wheel.step(1, DT), gas: 0.3 }; }); const most = Math.max(...yaw); expect(yaw.findIndex((y) => y > most * 0.9) * DT).toBeLessThan(0.4); } });
  it('runs straight again within 0.8 s of a tap, up to 145 km/h', () => { for (const speed of [20, 30, 40]) { const c = at(speed), wheel = new Wheel(); go(c, PACKED, 1.05, (t) => ({ wheel: wheel.step(t < 0.25 ? 1 : 0, DT), gas: 0.35 })); expect(Math.abs(c.wy) * DEG).toBeLessThan(2); expect(Math.abs(slideOf(c)) * DEG).toBeLessThan(2); } });
  it.each([['packed snow', PACKED], ['ice', ICE], ['loose snow', LOOSE]])('can be caught on %s by somebody who is 0.2 s late', (_, on) => {
    const c = at(22), wheel = new Wheel(), seen: number[] = []; let most = 0;
    go(c, on, 4, (t) => { seen.push(slideOf(c)); const s = seen[Math.max(0, seen.length - 13)]!; most = Math.max(most, Math.abs(slideOf(c))); return { wheel: wheel.step(t < 0.5 ? 1 : Math.abs(s) > 0.12 ? Math.sign(s) : 0, DT), gas: 0.5, hand: t > 0.2 && t < 0.5 }; });
    expect(most * DEG).toBeLessThan(35); expect(Math.abs(slideOf(c)) * DEG).toBeLessThan(2);
  });
  it('holds a slide on the gas while the key is held, and ends it when the key is let go', () => {
    const swing = (after: number) => { const c = at(18), wheel = new Wheel(), out: number[] = []; go(c, PACKED, 3.5, (t) => { if (t > 1.5) out.push(Math.abs(slideOf(c)) * DEG); return { wheel: wheel.step(t < 1 ? 1 : after, DT), gas: 1, hand: t > 0.33 && t < 0.67 }; }); return out; };
    const held = swing(1); expect(held[0]).toBeGreaterThan(20); expect(Math.max(...held)).toBeLessThan(60); expect(swing(0).at(-1)).toBeLessThan(2);
  });
  it('turns right round on the handbrake within 2.6 s', () => { for (const speed of [14, 20]) { const c = at(speed), wheel = new Wheel(); go(c, PACKED, 2.6, (t) => ({ wheel: wheel.step(1, DT), hand: t < 0.85, gas: t < 0.85 ? 0 : 1 })); expect(Math.abs(c.yaw) * DEG).toBeGreaterThan(175); } });
});
