import { describe, expect, it } from 'vitest';
import type { Jet } from '../../../arctic-engine/water/jets.ts';
import { JETS, Ring } from '../../../arctic-engine/water/drops.ts';
import { Spray } from '../src/view/spray.ts';

/** A spray that only writes down what it is asked for. */
const written = () => { const spray = new Spray(), list: { j: Jet; count: number }[] = []; Object.assign(spray, { drops: { add: (j: Jet, count: number) => { list.push({ j, count }); } } }); return { spray, list }; };
const boat = { x: 3, y: 0, z: 4, yaw: 0.7, vx: 20, vz: 23, speed: 31, slip: 12, boost: 1 }, eye = { x: 0, z: 0 };

describe('spray', () => {
  it('gives places away again in the order in which they end', () => {
    const r = new Ring(100);
    expect(r.take(60, 1)).toBe(0); expect(r.take(30, 2)).toBe(60); expect([r.tail.value, r.live.value]).toEqual([0, 90]);
    r.sweep(1.5); expect([r.tail.value, r.live.value]).toEqual([60, 30]);
    // Over the end of the row, and with the oldest lost where there is no room.
    expect(r.take(50, 3)).toBe(90); expect([r.tail.value, r.live.value]).toEqual([60, 80]);
    r.take(40, 4); expect(r.live.value).toBeLessThanOrEqual(100); r.sweep(9); expect(r.live.value).toBe(0);
  });
  it('has room for eight boats that all drift with a boost, and for what falls beside them', () => {
    const { spray, list } = written(); for (let n = 0; n < 8; n++) spray.boat(boat, 1 / 30, eye);
    for (let n = 0; n < 2; n++) spray.splash(0, 0, 20);
    spray.plume(0, 0, 2); expect(list.length).toBeLessThanOrEqual(JETS);
    for (const { j, count } of list) { expect(Object.values(j).every(Number.isFinite)).toBe(true); expect(count).toBeGreaterThan(0); expect(Number.isInteger(count)).toBe(true); }
  });
  it('throws as much in a second at any frame rate', () => {
    const all = [30, 60, 144].map((rate) => { const { spray, list } = written(); for (let n = 0; n < rate; n++) spray.boat(boat, 1 / rate, eye); return list.reduce((sum, l) => sum + l.count, 0); });
    expect(Math.max(...all) / Math.min(...all)).toBeLessThan(1.03);
  });
  it('leaves a boat alone that lies still or is far away', () => {
    const { spray, list } = written(); spray.boat({ ...boat, speed: 0 }, 1 / 60, eye); spray.boat({ ...boat, x: 300 }, 1 / 60, eye); expect(list).toHaveLength(0);
  });
  it('starts and ends the drops at the waves, and on land nowhere', () => {
    const levels = (course: object) => { const spray = new Spray(), list: number[][] = []; Object.assign(spray, { course, level: () => 1.5, drops: { add: (j: Jet, _: number, level: number, open: number) => { list.push([j.y, level, open]); } } }); spray.splash(0, 0, 10); return list; };
    for (const [y, level, open] of levels({ sea: {}, open: () => 0.4 })) { expect(y).toBeCloseTo(1.6); expect([level, open]).toEqual([1.5, 0.4]); }
    for (const [, level, open] of levels({ rules: {} })) { expect(level).toBeLessThan(-50); expect(open).toBe(-1); }
  });
});
