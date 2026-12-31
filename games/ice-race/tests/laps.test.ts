import { expect, test } from 'vitest';
import { LapBook } from '../src/laps.ts';
import { autopilot } from '../src/sim/autopilot.ts';
import { COURSES } from '../src/sim/courses.ts';
import { LAPS, newRace, RATE, step } from '../src/sim/race.ts';

const drive = (every: number, late = 0) => {
  const race = newRace(COURSES[0]!, 2, 7), book = new LapBook(), sum = [0, 0], seen = [0, 0];
  for (let n = 0; n < 6 * 60 * RATE && race.boats.some((b) => !b.finish); n++) {
    step(race, race.boats.map((b, k) => autopilot(race.course, b, k * 3, true, race.tick)));
    if (race.tick < late || (n % every && race.boats.some((b) => !b.finish))) continue;
    const before = race.boats.map((_, k) => book.last(k)); book.hear(race);
    race.boats.forEach((_, k) => { if (book.last(k) !== before[k]) { sum[k]! += book.last(k); seen[k]!++; } });
  }
  return { race, book, sum, seen };
};

test('lap times add up to the time at the finish, also when pictures are far apart', () => {
  for (const every of [1, 12]) {
    const { race, book, sum, seen } = drive(every);
    expect(seen).toEqual([LAPS, LAPS]);
    race.boats.forEach((b, n) => { expect(b.finish).toBeGreaterThan(0); expect(sum[n]).toBeCloseTo(b.finish / RATE, 1); expect(book.best(n)).toBeLessThanOrEqual(sum[n]! / LAPS); });
  }
  const exact = drive(1), rough = drive(12);
  for (const n of [0, 1]) expect(Math.abs(exact.book.best(n) - rough.book.best(n))).toBeLessThan(0.1);
});
test('the lap in which someone comes back has no time', () => {
  const { seen } = drive(1, 10 * RATE);
  expect(seen).toEqual([LAPS - 1, LAPS - 1]);
  expect(new LapBook().best(0)).toBe(0);
});
test('a lap that ended while the page stood still has no time, and neither has the next', () => {
  const { race, seen } = drive(20 * RATE);
  expect(race.boats.every((b) => b.finish)).toBe(true);
  expect(seen).toEqual([0, 0]);
});
