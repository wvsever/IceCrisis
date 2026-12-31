import { expect, test } from 'vitest';
import { estimateHdrColor, HdrTargetAccounting } from '../src/rendering/hdr-target-accounting';

test('single-sample, resolved multisample and non-square mip chains remain distinct', () => {
  expect(estimateHdrColor(4, 2, 0, false)).toEqual({ baseColorBytes: 64, mipColorBytes: 0, multisampleColorBytes: 0, totalColorBytes: 64 });
  expect(estimateHdrColor(4, 2, 4, true)).toEqual({ baseColorBytes: 64, mipColorBytes: 24, multisampleColorBytes: 256, totalColorBytes: 344 });
  expect(estimateHdrColor(5, 3, 0, true)?.mipColorBytes).toBe(24);
  expect(estimateHdrColor(1, 1, 4, true)?.totalColorBytes).toBe(40);
});

test('rejects invalid dimensions, unsupported sample counts and unsafe byte totals', () => {
  for (const width of [0, -1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER]) expect(estimateHdrColor(width, 10, 4, true)).toBeNull();
  expect(estimateHdrColor(4, 4, 2, false)).toBeNull();
});

test('resize history is configuration-local, not an allocation or residency claim', () => {
  const t = new HdrTargetAccounting(4, false);
  expect(t.report().current).toBeNull();
  t.configured(1, 1); t.configured(8, 4); t.configured(8, 4); t.configured(4, 2);
  expect(t.report()).toMatchObject({ configurations: 3, peakColorBytes: 1280, current: { totalColorBytes: 320 },
    depthBytes: null, actualResidentBytes: null, disposed: false });
  t.release(); t.release(); t.configured(16, 16);
  expect(t.report()).toMatchObject({ configurations: 3, peakColorBytes: 1280, current: null, dimensions: null, disposed: true });
});
