import { expect, test } from 'vitest';
import { clock, told, withResult, type Records } from '../src/records';

test('keeps the best of every run, for each level apart', () => {
  const first = withResult(undefined, 1, { seconds: 700, fish: 9, stones: 1 }), second = withResult(first, 1, { seconds: 612.4, fish: 4, stones: 3 }), both = withResult(second, 2, { seconds: 300, fish: 0, stones: 0 });
  expect(second).toEqual({ 1: { seconds: 612.4, fish: 9, stones: 3 } }); expect(both[1]).toEqual(second[1]); expect(first[1]!.seconds).toBe(700);
  expect(told(both, 1, { fish: 12, stones: 3 })).toBe('10:12, 9/12 fish, 3/3 stones'); expect(told(both, 3, { fish: 1, stones: 1 })).toBe(''); expect(clock(59.9)).toBe('0:59');
});
test('survives nonsense in the browser', () => {
  const odd = { 1: { seconds: 'x', fish: null, stones: 2 } } as unknown as Records; expect(told(odd, 1, { fish: 1, stones: 1 })).toBe('');
  expect(withResult(odd, 1, { seconds: 5, fish: 1, stones: 1 })).toEqual({ 1: { seconds: 5, fish: 1, stones: 1 } });
});
