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

test('missing timestamp intervals cannot combine stale measurements or spend recovery cooldown', () => {
  const s = new Sharpness();
  for (let i = 0; i < 21; i++) expect(s.measured(25, i * 17)).toBe(false);
  expect(s.measured(25, 5000)).toBe(false);
  expect(s.diagnostics()).toMatchObject({ share: 1, settlingSamples: 5, windowSamples: 0 });
  for (let i = 1; i <= 21; i++) s.measured(25, 5000 + i * 17);
  const reduced = s.share;
  expect(reduced).toBeLessThan(1);
  for (let i = 0; i < 60; i++) s.measured(5, 20000 + i * 17);
  expect(s.share).toBe(reduced);
});

test('one failed recovery probe doubles patience only once across consecutive reductions', () => {
  const s = new Sharpness();
  let now = 0;
  const samples = (ms: number, count: number) => {
    for (let i = 0; i < count; i++) s.measured(ms, now += 17);
  };
  samples(22, 22);
  expect(s.share).toBeCloseTo(0.75);
  while (s.share < 0.8 && now < 10000) samples(8, 1);
  expect(s.share).toBeCloseTo(0.85);
  samples(18, 22);
  expect(s.diagnostics().recoveryDelay).toBe(6000);
  samples(40, 22);
  expect(s.share).toBeCloseTo(0.6);
  expect(s.diagnostics().recoveryDelay).toBe(6000);
  // A long period of continuous healthy full-quality evidence clears the penalty.
  samples(5, 10000);
  expect(s.share).toBeCloseTo(1);
  expect(s.diagnostics().recoveryDelay).toBe(3000);
});

test('invalid and backwards clocks do not consume settling samples', () => {
  const s = new Sharpness();
  s.measured(20, 100);
  const before = s.diagnostics();
  for (const now of [NaN, Infinity, 99]) expect(s.measured(20, now)).toBe(false);
  expect(s.diagnostics()).toEqual(before);
});
