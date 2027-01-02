import { describe, expect, it } from 'vitest';
import { RALLY_CAR } from '../../../arctic-engine/sim/car.ts';
import { Dents, dentOf, LAMPS } from '../src/view/dents.ts';

const { half, nose, tail } = RALLY_CAR.body;
describe('What a blow leaves on the car', () => {
  it('goes in from the side that was hit, and deeper the harder it was', () => {
    expect(dentOf(0.3, nose, 8).way[2]).toBe(-1); expect(dentOf(0.3, tail, 8).way[2]).toBe(1); expect(dentOf(half, -0.1, 8).way[0]).toBe(-1); expect(dentOf(-half, -0.1, 8).way[0]).toBe(1);
    expect(dentOf(0, nose, 9).deep).toBeGreaterThan(dentOf(0, nose, 4).deep);
  });
  it('never reaches the driver or a wheel, however hard', () => {
    expect(dentOf(half, -0.1, 90).deep).toBeLessThanOrEqual(0.07); expect(dentOf(half, RALLY_CAR.front, 90).deep).toBeLessThan(0.05); expect(dentOf(0, nose, 90).deep).toBeLessThan(0.16);
    const d = new Dents(); for (let n = 0; n < 50; n++) { d.hit(half, -0.1, 20); d.hit(0, nose, 20); d.hit(half, RALLY_CAR.front, 20); d.fell(20, true); } for (const o of d.all) expect(o.deep).toBeLessThanOrEqual(Math.abs(o.way[2]) > 0.5 ? 0.17 : 0.07);
  });
  it('leaves every lamp of a new car whole', () => { const { bar, rest } = new Dents() as unknown as Record<'bar' | 'rest', { value: { toArray(): number[] } }>; expect([...bar.value.toArray(), ...rest.value.toArray()]).toEqual(LAMPS.map(() => 0)); });
  it('leaves a soft touch without a mark, and breaks lamps and bumper where a hard one lands', () => {
    const d = new Dents(); d.hit(0.6, nose, 1); expect(d.any).toBe(false); d.hit(0.6, nose, 2.5); expect(d.any).toBe(true); expect(d.broken).not.toContain(true); expect(d.loose.front).toBe(0);
    d.hit(0.6, nose, 9); expect(d.broken[LAMPS.findIndex((l) => l[0] === 0.527)]).toBe(true); expect(d.broken[4]).toBe(false); expect(d.broken[6]).toBe(false); expect(d.loose).toMatchObject({ frontSide: 1, rear: 0 }); expect(d.loose.front).toBeGreaterThan(0.03); expect(d.shine).toBeLessThan(1);
  });
  it('keeps the worst when there are many, and is whole again for a new run', () => {
    const d = new Dents(); d.hit(0, nose, 12); for (let n = 0; n < 12; n++) d.hit(half * (n % 2 ? 1 : -1), -1.7 + n * 0.3, 3); expect(d.all.length).toBe(6); expect(Math.max(...d.all.map((o) => o.deep))).toBe(dentOf(0, nose, 12).deep);
    d.fell(5, false); expect(d.all.some((o) => o.way[1])).toBe(false); d.clear(); expect(d.any).toBe(false); expect(d.shine).toBe(1); expect(d.loose.front).toBe(0);
  });
});
