import { expect, test } from 'vitest';
import { Recent } from '../../../../arctic-engine/gpu/recent.ts';
import { describe as text, type Report } from '../src/rendering/stats';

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

test('the text to copy names the machine, the settings and every pass', () => {
  const spread = { p50: 16.7, p95: 18, p99: 25, samples: 600 }, drawn = { calls: 40, triangles: 190366 };
  const report: Report = { renderer: 'Test GPU', quality: 'high', width: 1920, height: 1080, pixelRatio: 1, frame: spread, cpu: spread,
    passes: { shadow: drawn, mirror: drawn, main: drawn, total: drawn }, peak: { main: drawn, total: drawn } };
  for (const part of ['Test GPU', 'high', '1920 x 1080', '60 per second', 'p99 25.0', 'Shadow', 'Mirror', 'Main', 'Total', '190,366']) expect(text(report)).toContain(part);
});
