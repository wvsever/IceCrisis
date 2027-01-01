import { expect, test } from 'vitest';
import { FurLockHistory } from '../../creatures/fur-lock-history.ts';

test('only the continuously active prefix survives changes in simulation LOD', () => {
  const history = new FurLockHistory();
  expect(history.prepare(51200)).toBe(0);
  expect(history.prepare(51200)).toBe(51200);
  expect(history.prepare(19200)).toBe(19200);
  expect(history.prepare(51200)).toBe(19200);
  expect(history.prepare(51200)).toBe(51200);
});

test('hidden, teleported and recycled coats cannot inherit prior motion', () => {
  const history = new FurLockHistory();
  expect(history.prepare(19200)).toBe(0);
  history.reset();
  expect(history.prepare(19200)).toBe(0);
  expect(history.prepare(0)).toBe(0);
  expect(history.prepare(19200)).toBe(0);
  expect(new FurLockHistory().prepare(19200)).toBe(0);
});

test('invalid counts cannot change the active prefix', () => {
  const history = new FurLockHistory();
  history.prepare(512);
  for (const count of [-1, 0.5, Infinity, NaN]) expect(() => history.prepare(count)).toThrow(RangeError);
  expect(history.prepare(512)).toBe(512);
});
