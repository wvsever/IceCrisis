import { expect, test } from 'vitest';
import { Recent } from '../../gpu/recent.ts';

test('empty and repeated snapshots are independent', () => {
  const recent = new Recent(4);
  const empty = { p50: 0, p95: 0, p99: 0, samples: 0 };
  const first = recent.spread();
  expect(first).toEqual(empty);
  first.p95 = 99;
  expect(recent.spread()).toEqual(empty);
  recent.add(3);
  const sample = recent.spread();
  expect(sample).toEqual({ p50: 3, p95: 3, p99: 3, samples: 1 });
  sample.samples = 999;
  expect(recent.spread()).toEqual({ p50: 3, p95: 3, p99: 3, samples: 1 });
});

test('each observation invalidates the snapshot, including on ring wrap', () => {
  const recent = new Recent(4);
  for (const n of [40, 20, 10, 30]) recent.add(n);
  const first = recent.spread();
  expect(first).toEqual({ p50: 20, p95: 40, p99: 40, samples: 4 });
  recent.add(5);
  expect(recent.spread()).toEqual({ p50: 10, p95: 30, p99: 30, samples: 4 });
  recent.add(60);
  expect(recent.spread()).toEqual({ p50: 10, p95: 60, p99: 60, samples: 4 });
  expect(first).toEqual({ p50: 20, p95: 40, p99: 40, samples: 4 });
});
