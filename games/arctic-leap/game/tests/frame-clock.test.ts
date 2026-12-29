import { expect, test } from 'vitest';
import { FrameClock } from '../src/rendering/frame-clock';
import { DT } from '../src/simulation/constants';

test('presentation congestion does not alter fixed-step tick advancement', () => {
  function run(admit: (i: number) => boolean) {
    const clock = new FrameClock();
    clock.reset(0);
    let waiting = 0, ticks = 0, presentations = 0, visualTime = 0;
    for (let i = 1; i <= 120; i++) {
      const now = i * 1000 / 60;
      waiting = Math.min(waiting + clock.tick(now), 5 * DT);
      while (waiting >= DT) { waiting -= DT; ticks++; }
      if (admit(i)) { visualTime += clock.present(now); presentations++; }
    }
    return { ticks, waiting, presentations, visualTime };
  }
  const normal = run(() => true);
  const congested = run(i => i % 4 === 0);
  expect(congested.ticks).toBe(normal.ticks);
  expect(congested.waiting).toBe(normal.waiting);
  expect(congested.presentations).toBe(30);
  expect(normal.presentations).toBe(120);
  expect(congested.visualTime).toBeCloseTo(normal.visualTime);
  expect(normal.ticks).toBeGreaterThanOrEqual(119);
});

test('exclusive startup discards compilation time', () => {
  const clock = new FrameClock();
  clock.reset(100);
  expect(clock.tick(116, true)).toBe(0);
  expect(clock.present(116)).toBe(0);
  expect(clock.tick(2000, true)).toBe(0);
  expect(clock.tick(2016)).toBeCloseTo(0.016);
  expect(clock.present(2016)).toBeCloseTo(0.016);
});

test('browser stall clamp is retained separately for each cadence', () => {
  const clock = new FrameClock();
  clock.reset(0);
  expect(clock.tick(1000)).toBe(0.25);
  expect(clock.tick(1010)).toBeCloseTo(0.01);
  expect(clock.present(1010)).toBe(0.25);
  expect(clock.present(1020)).toBeCloseTo(0.01);
  clock.reset(5000);
  expect(clock.tick(5010)).toBeCloseTo(0.01);
  expect(clock.present(5010)).toBeCloseTo(0.01);
});
