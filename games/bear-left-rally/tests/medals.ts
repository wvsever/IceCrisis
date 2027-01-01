/** Drives stages for each of their medals. In three files, `medals-*.test.ts`, as Vitest runs files side by side. */
import { describe, expect, it } from 'vitest';
import { medalOf } from '../src/records.ts';
import { COURSES } from '../src/sim/courses.ts';
import { autopilot } from '../src/sim/driver.ts';
import { newRun, RATE, step } from '../src/sim/rally.ts';
import { stage as stageOf } from '../src/sim/stage.ts';

/** Every third stage, from `from` on. */
export const medals = (from: 0 | 1 | 2) => describe.each(COURSES.filter((_, n) => n % 3 === from).map((c) => c.id))('%s', (id) => {
  it.each([['gold', 0.74], ['silver', 0.66], ['bronze', 0.56]] as const)('can be driven for %s without hitting anything', (medal, brave) => {
    const stage = stageOf(id), r = newRun(stage); while (r.finish === null && r.tick < RATE * 400) step(stage, r, autopilot(stage, r, brave));
    expect(r.finish).not.toBeNull(); expect(medalOf(r.finish!, stage.medals)).toBe(medal); expect(r.resets).toBe(0); expect(r.down).toEqual([]); expect(r.car.harm.body).toBe(0);
  }, 30_000);
});
