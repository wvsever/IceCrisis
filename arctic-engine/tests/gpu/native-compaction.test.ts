import { expect, test } from 'vitest';
import { compactionLayout, indirectTemplate, MAX_COMPACTION_INSTANCES } from '../../gpu/compute/native-compaction.ts';

test('compaction storage is bounded and handles partial and empty groups', () => {
  expect(compactionLayout(0)).toEqual({ groups: 0, slots: 1, blocks: 1, reservedBytes: 16 });
  expect(compactionLayout(64)).toEqual({ groups: 1, slots: 64, blocks: 1, reservedBytes: 520 });
  expect(compactionLayout(65)).toEqual({ groups: 2, slots: 65, blocks: 2, reservedBytes: 532 });
  expect(compactionLayout(MAX_COMPACTION_INSTANCES).groups).toBe(4096);
  for (const n of [-1, 0.5, NaN, Infinity, MAX_COMPACTION_INSTANCES + 1])
    expect(() => compactionLayout(n)).toThrow(RangeError);
});

test('indirect templates preserve immutable geometry and zero instance fields', () => {
  const ordinary = new Uint32Array(indirectTemplate({ indexed: false, vertexCount: 6, firstVertex: 3 }));
  expect([...ordinary]).toEqual([6, 0, 3, 0]);
  const indexed = indirectTemplate({ indexed: true, indexCount: 9, firstIndex: 12, baseVertex: -4 });
  expect([...new Int32Array(indexed)]).toEqual([9, 0, 12, -4, 0]);
  expect(() => indirectTemplate({ indexed: false, vertexCount: -1 })).toThrow(RangeError);
  expect(() => indirectTemplate({ indexed: true, indexCount: 3, firstIndex: 0x100000000 })).toThrow(RangeError);
  expect(() => indirectTemplate({ indexed: true, indexCount: 3, baseVertex: 0x80000000 })).toThrow(RangeError);
});
