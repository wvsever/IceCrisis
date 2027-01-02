/** Drives stages for each of their medals, at each level. In three files, `medals-*.test.ts`, as Vitest runs files side by side. */
import { describe, expect, it } from 'vitest';
import { MEDALS, medalOf } from '../src/records.ts';
import { COURSES } from '../src/sim/courses.ts';
import { autopilot } from '../src/sim/driver.ts';
import { newRun, RATE, step } from '../src/sim/rally.ts';
import { atLevel, LEVELS } from '../src/sim/levels.ts';
import { stage as stageOf } from '../src/sim/stage.ts';

/** How much of the grip the driver dares to use for each medal. An expert has to dare more. */
const DARES = { beginner: [0.74, 0.66, 0.56], intermediate: [0.74, 0.66, 0.56], expert: [0.82, 0.74, 0.66] } as const;

/** Every third stage, from `from` on. */
export const medals = (from: 0 | 1 | 2) => describe.each(COURSES.filter((_, n) => n % 3 === from).map((c) => c.id))('%s', (id) => {
  it.each(LEVELS.flatMap((l) => (['gold', 'silver', 'bronze'] as const).map((medal, n) => [medal, l.id, l, DARES[l.id][n]!] as const)))('can be driven for %s at %s without hitting anything', (medal, name, level, brave) => {
    const stage = atLevel(stageOf(id), level), r = newRun(stage); while (r.finish === null && r.tick < RATE * 400) step(stage, r, autopilot(stage, r, brave));
    expect(r.finish).not.toBeNull(); if (name === 'beginner') expect(r.finish!).toBeLessThanOrEqual(stage.medals[MEDALS.indexOf(medal)]!); else expect(medalOf(r.finish!, stage.medals)).toBe(medal); expect(r.resets).toBe(0); expect(r.down).toEqual([]); expect(r.car.harm.body).toBe(0);
  }, 30_000);
});
