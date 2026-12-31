import { afterEach, expect, test, vi } from 'vitest';
import { ComputePassTiming } from '../../gpu/compute/compute-pass-timing.ts';

function setup() {
  vi.stubGlobal('GPUMapMode', { READ: 1 });
  let values = new BigUint64Array([0n, 0n]);
  const maps: { resolve: () => void; reject: (error: Error) => void }[] = [];
  const query = { destroy: vi.fn() };
  const read = {
    mapAsync: vi.fn(() => new Promise<void>((resolve, reject) => maps.push({ resolve, reject }))),
    getMappedRange: vi.fn(() => values.buffer),
    unmap: vi.fn(),
  };
  const timer = new ComputePassTiming(query as unknown as GPUQuerySet, {} as GPUBuffer, read as unknown as GPUBuffer);
  return { timer, read, query, maps, set(start: bigint, end: bigint) { values = new BigUint64Array([start, end]); } };
}
afterEach(() => vi.unstubAllGlobals());

test('persistent slot fences duplicate maps and remains reserved until asynchronous collection settles', async () => {
  const { timer, read, maps, set } = setup();
  set(10n, 10n);
  expect(timer.begin()).toBeDefined();
  const reading = timer.collect('quantized');
  expect(timer.begin()).toBeUndefined();
  await expect(timer.collect('duplicate')).rejects.toThrow('No reserved');
  expect(() => timer.cancel()).toThrow('collection pending');
  expect(timer.report()).toMatchObject({ pending: 1, skipped: 1, samples: 0 });
  expect(read.mapAsync).toHaveBeenCalledTimes(1);
  maps[0]!.resolve();
  await reading;
  expect(read.unmap).toHaveBeenCalledTimes(1);
  expect(timer.report()).toMatchObject({ pending: 0, samples: 1, discarded: 0, last: { label: 'quantized', milliseconds: 0 } });
  // Diagnostics cannot mutate the timer's stored reading.
  timer.report().last!.milliseconds = 99;
  expect(timer.report().last!.milliseconds).toBe(0);
  expect(timer.begin()).toBeDefined();
  timer.cancel();
  expect(timer.report()).toMatchObject({ pending: 0, discarded: 1 });
  await expect(timer.collect('unreserved')).rejects.toThrow('No reserved');
});

test('both invalid range and asynchronous mapping failure discard rather than manufacture samples', async () => {
  const { timer, maps, read, set } = setup();
  for (const [start, end] of [[5n, 4n], [0n, 2n ** 54n]] as const) {
    set(start, end);
    timer.begin();
    const reading = timer.collect('invalid');
    maps.at(-1)!.resolve();
    await reading;
  }
  timer.begin();
  const failed = timer.collect('failed-map');
  maps.at(-1)!.reject(Error('mapping failed'));
  await failed;
  expect(read.unmap).toHaveBeenCalledTimes(2);
  expect(timer.report()).toMatchObject({ pending: 0, samples: 0, discarded: 3, last: null });
});

test('terminal disposal invalidates an outstanding map without double-counting or reviving it', async () => {
  const { timer, query, read, maps, set } = setup();
  set(0n, 1_000_000n);
  timer.begin();
  const reading = timer.collect('retired');
  timer.dispose();
  expect(timer.report()).toMatchObject({ status: 'closed', pending: 0, discarded: 1 });
  expect(query.destroy).toHaveBeenCalledTimes(1);
  maps[0]!.reject(Error('owning buffer destroyed'));
  await reading;
  expect(read.getMappedRange).not.toHaveBeenCalled();
  expect(timer.report()).toMatchObject({ status: 'closed', pending: 0, samples: 0, discarded: 1, last: null });
  expect(timer.begin()).toBeUndefined();
  timer.dispose();
  expect(query.destroy).toHaveBeenCalledTimes(1);
});
