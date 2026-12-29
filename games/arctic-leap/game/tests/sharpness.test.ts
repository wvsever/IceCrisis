import { expect, test } from 'vitest';
import { Sharpness } from '../src/rendering/sharpness';

/** Plays `seconds` at 60 pictures per second on a card that needs `cost(now)` milliseconds for a full picture. Returns the shares it went through. */
function play(sharpness: Sharpness, seconds: number, cost: (now: number) => number, from = 0) {
  const shares = [sharpness.share];
  for (let i = 0; i < seconds * 60; i++) {
    const now = from + (i * 1000) / 60;
    if (sharpness.measured(cost(now) * sharpness.share ** 2, now)) shares.push(sharpness.share);
  }
  return shares;
}

test('stays sharp while there is time enough', () => {
  expect(play(new Sharpness(), 60, () => 14)).toEqual([1]);
});

test('gives way within a second and then holds still', () => {
  const sharpness = new Sharpness();
  const shares = play(sharpness, 1, () => 22);
  expect(shares).toHaveLength(2);
  expect(sharpness.share).toBeCloseTo(0.75);
  expect(play(sharpness, 60, () => 22, 1000)).toHaveLength(1);
});

test('is sharp again after a heavy moment, but not at once', () => {
  const sharpness = new Sharpness();
  play(sharpness, 2, () => 25);
  const soft = sharpness.share;
  play(sharpness, 1, () => 8, 2000);
  expect(sharpness.share).toBe(soft);
  play(sharpness, 20, () => 8, 3000);
  expect(sharpness.share).toBe(1);
});

test('comes back on a card that lowers its clock when it has time to spare', () => {
  const sharpness = new Sharpness();
  play(sharpness, 2, () => 25);
  // 12 milliseconds at full size, and hardly less at a smaller one.
  for (let i = 0; i < 40 * 60; i++) sharpness.measured(12 * (0.55 + 0.45 * sharpness.share), 2000 + i * 17);
  expect(sharpness.share).toBe(1);
});

test('never goes below its limit, however slow the card is', () => {
  const sharpness = new Sharpness();
  play(sharpness, 30, () => 200);
  expect(sharpness.share).toBeCloseTo(0.6);
});

test('changes less and less often when the load keeps coming back', () => {
  const sharpness = new Sharpness(), wave = (now: number) => (now % 8000 < 4000 ? 24 : 9);
  const early = play(sharpness, 60, wave).length, late = play(sharpness, 60, wave, 240_000).length;
  expect(late).toBeLessThan(early);
});

test('one slow picture and missing measurements do not count', () => {
  const sharpness = new Sharpness();
  for (let i = 0; i < 300; i++) sharpness.measured(i % 20 ? 9 : 80, i * 17);
  for (const none of [0, NaN, -1]) for (let i = 0; i < 60; i++) expect(sharpness.measured(none, 9000)).toBe(false);
  expect(sharpness.share).toBe(1);
});

test('a viewport change clears partial samples and restarts settling without changing share', () => {
  const sharpness = new Sharpness();
  for (let i = 0; i < 21; i++) expect(sharpness.measured(25, i * 17)).toBe(false);
  sharpness.resetMeasurements();
  for (let i = 0; i < 21; i++) expect(sharpness.measured(25, 1000 + i * 17)).toBe(false);
  expect(sharpness.share).toBe(1);
  expect(sharpness.measured(25, 1400)).toBe(true);
  const selected = sharpness.share;
  sharpness.resetMeasurements();
  expect(sharpness.share).toBe(selected);
});
