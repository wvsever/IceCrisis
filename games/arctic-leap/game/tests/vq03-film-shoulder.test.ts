import { expect, test } from 'vitest';
import { FILM, FILM_SHOULDER, filmHighlightShoulder } from '../src/rendering/film';

const neutral = (x: number) => filmHighlightShoulder([x, x, x])[0];

test('the shoulder retains blacks, midtones and the original response through its knee', () => {
  for (const rgb of [[0, 0, 0], [0.08, 0.15, 0.3], [0.8, 0.5, 0.2]] as const) {
    expect(filmHighlightShoulder(rgb)).toEqual(rgb);
  }
  expect(neutral(FILM_SHOULDER.knee)).toBeCloseTo(0.8, 12);
  expect(neutral(FILM_SHOULDER.peak)).toBeCloseTo(1, 12);
});

test('highlights formerly hard-clipped at 1 now retain a strictly increasing response', () => {
  let last = neutral(0);
  for (let i = 1; i <= 1200; i++) {
    const next = neutral(i / 1000);
    expect(next).toBeGreaterThan(last);
    expect(next).toBeLessThanOrEqual(1 + 1e-12);
    last = next;
  }
  expect(neutral(1)).toBeLessThan(neutral(1.1));
  expect(neutral(1.1)).toBeLessThan(neutral(1.19));
  const step = 1e-5;
  expect((neutral(0.8 + step) - neutral(0.8)) / step).toBeCloseTo(1, 4);
  expect((neutral(1.2) - neutral(1.2 - step)) / step).toBeCloseTo(0, 4);
});

test('common highlight scaling preserves RGB ratios without clipping individual channels', () => {
  const input = [1.18, 1.05, 0.68] as const;
  const output = filmHighlightShoulder(input);
  expect(output[0]).toBeLessThanOrEqual(1);
  expect(output[1] / output[0]).toBeCloseTo(input[1] / input[0], 12);
  expect(output[2] / output[0]).toBeCloseTo(input[2] / input[0], 12);
  expect(filmHighlightShoulder([2, 1, 0.5])[0]).toBeCloseTo(1, 12);
  expect(FILM).toContain('t * t / 0.8');
  expect(FILM).not.toContain('min(c, 1.0)');
});
