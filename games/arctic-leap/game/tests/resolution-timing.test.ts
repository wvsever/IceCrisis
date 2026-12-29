import { expect, test } from 'vitest';
import { ResolutionTiming } from '../src/rendering/resolution-timing';

test('a decision fences pending peers before actual resize', () => {
  const timing = new ResolutionTiming();
  timing.resize(1920, 1080, 1920, 1080);
  const old = timing.generation;
  let applied = 0;
  expect(timing.accept(old, () => { applied++; return true; })).toBe(true);
  expect(timing.accept(old, () => { applied++; })).toBe(false);
  expect(applied).toBe(1);
  timing.resize(1440, 810, 1920, 1080);
  expect(timing.accept(old, () => { applied++; })).toBe(false);
  expect(timing.accept(timing.generation, () => { applied++; })).toBe(true);
  expect(applied).toBe(2);
});

test('same dimensions preserve the window; canvas-only changes fence it', () => {
  const timing = new ResolutionTiming();
  expect(timing.resize(960, 540, 1600, 900)).toBe(true);
  const initial = timing.generation;
  expect(timing.resize(960, 540, 1600, 900)).toBe(false);
  expect(timing.generation).toBe(initial);
  expect(timing.resize(960, 540, 1920, 1080)).toBe(true);
  expect(timing.accept(initial, () => { throw Error('stale'); })).toBe(false);
  timing.resize(960, 540, 1600, 900);
  expect(timing.accept(initial, () => { throw Error('stale after return to dimensions'); })).toBe(false);
});

test('current delayed completions can contribute until a decision', () => {
  const timing = new ResolutionTiming();
  timing.resize(1280, 720, 1920, 1080);
  const generation = timing.generation;
  expect(timing.accept(generation, () => false)).toBe(true);
  expect(timing.accept(generation, () => {})).toBe(true);
  expect(timing.generation).toBe(generation);
});
