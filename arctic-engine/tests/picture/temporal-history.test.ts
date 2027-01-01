import { expect, test } from 'vitest';
import { resolveHistory, validateHistorySettings, type HistoryInputs } from '../../picture/temporal-history.ts';

const settings = { absoluteDepthTolerance: 0.02, relativeDepthTolerance: 0.01, historyWeight: 0.8 };
const base: HistoryInputs = {
  current: [2, 4, 8], history: [0, 5, 20], minimum: [1, 3, 6], maximum: [3, 6, 10],
  expectedPreviousDepth: 10, sampledPreviousDepth: 10.1, valid: 1, surfaceMatch: 1, reactive: 0,
};
const resolve = (overrides: Partial<HistoryInputs> = {}) => resolveHistory({ ...base, ...overrides }, settings);

test('clips history to current HDR neighbourhood before blending, without SDR clipping', () => {
  const result = resolve();
  expect(result.weight).toBe(0.8);
  expect(result.colour).toEqual([1.2, 4.8, 9.6]);
});

test('rejects disocclusions in both directions in previous-camera linear metres', () => {
  for (const sampledPreviousDepth of [9.5, 10.5, 0, -1, NaN, Infinity])
    expect(resolve({ sampledPreviousDepth })).toEqual({ colour: base.current, weight: 0 });
  expect(resolve({ expectedPreviousDepth: 0 }).weight).toBe(0);
  expect(resolve({ sampledPreviousDepth: 9.9 }).weight).toBe(0.8);
});

test('reactivity continuously reduces history contribution and full reactivity rejects', () => {
  expect(resolve({ reactive: 0.5 })).toEqual({ colour: [1.6, 4.4, 8.8], weight: 0.4 });
  expect(resolve({ reactive: 1 })).toEqual({ colour: base.current, weight: 0 });
  for (const reactive of [-1, 1.1, NaN]) expect(resolve({ reactive }).weight).toBe(0);
});

test('rejects untracked surfaces, bad coverage and invalid HDR neighbourhoods', () => {
  const invalid: Partial<HistoryInputs>[] = [
    { valid: 0 }, { valid: 0.5 }, { surfaceMatch: 0 }, { surfaceMatch: 0.5 },
    { minimum: [3, 3, 6] }, { maximum: [3, 3, 10] },
    { history: [NaN, 1, 1] }, { history: [Infinity, 1, 1] }, { history: [-1, 1, 1] },
    { history: [65505, 1, 1] }, { minimum: [NaN, 0, 0] },
  ];
  for (const i of invalid) expect(resolve(i)).toEqual({ colour: base.current, weight: 0 });
  expect(resolve({ current: [NaN, 4, 8] })).toEqual({ colour: [0, 0, 0], weight: 0 });
});

test('settings require a finite nonnegative tolerance and history weight strictly below one', () => {
  for (const overrides of [{ absoluteDepthTolerance: -1 }, { relativeDepthTolerance: NaN },
    { relativeDepthTolerance: 1.1 }, { historyWeight: 1 }, { historyWeight: Infinity }])
    expect(() => validateHistorySettings({ ...settings, ...overrides })).toThrow();
  expect(resolveHistory(base, { ...settings, historyWeight: 0 })).toEqual({ colour: base.current, weight: 0 });
});
