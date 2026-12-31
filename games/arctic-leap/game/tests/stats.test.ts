import { expect, test } from 'vitest';
import { Recent } from '../../../../arctic-engine/gpu/recent.ts';

test('percentiles of a known row', () => {
  const recent = new Recent(200);
  for (let i = 100; i >= 1; i--) recent.add(i);
  expect(recent.spread()).toEqual({ p50: 50, p95: 95, p99: 99, samples: 100 });
});

test('one slow frame in a hundred shows in p99 only once it is more than one', () => {
  const recent = new Recent(200);
  for (let i = 0; i < 198; i++) recent.add(16);
  recent.add(90);
  recent.add(90);
  recent.add(90);
  expect(recent.spread()).toMatchObject({ p50: 16, p95: 16, p99: 90 });
});

test('old measurements make room for new ones', () => {
  const recent = new Recent(3);
  for (const v of [500, 1, 2, 3]) recent.add(v);
  expect(recent.spread()).toEqual({ p50: 2, p95: 3, p99: 3, samples: 3 });
});

test('nothing measured yet', () => expect(new Recent(5).spread()).toEqual({ p50: 0, p95: 0, p99: 0, samples: 0 }));
