import { expect, test } from 'vitest';
import { compactionLayout, MAX_COMPACTION_INSTANCES } from '../src/rendering/native-compaction';

test('compaction storage is bounded and handles partial and empty groups', () => {
  expect(compactionLayout(0)).toEqual({ groups: 0, slots: 1, blocks: 1, reservedBytes: 16 });
  expect(compactionLayout(64)).toEqual({ groups: 1, slots: 64, blocks: 1, reservedBytes: 520 });
  expect(compactionLayout(65)).toEqual({ groups: 2, slots: 65, blocks: 2, reservedBytes: 532 });
  expect(compactionLayout(MAX_COMPACTION_INSTANCES).groups).toBe(4096);
  for (const n of [-1, 0.5, NaN, Infinity, MAX_COMPACTION_INSTANCES + 1])
    expect(() => compactionLayout(n)).toThrow(RangeError);
});
