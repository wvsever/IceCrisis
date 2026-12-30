import { expect, test, vi } from 'vitest';
import { AssetByteCache } from '../src/assets/byte-cache';

const bytes = (...values: number[]) => Uint8Array.from(values).buffer;
const read = (value: ArrayBuffer) => [...new Uint8Array(value)];
const makeCache = () => new AssetByteCache({ maxEntries: 2, maxBytes: 4, maxPending: 2 });

test('coalesces concurrent exact-key requests and isolates producer and consumer mutations', async () => {
  const cache = makeCache(), source = bytes(1, 2);
  const load = vi.fn(async () => source);
  const [a, b] = await Promise.all([cache.get('rev1/a', load), cache.get('rev1/a', load)]);
  expect(load).toHaveBeenCalledTimes(1);
  new Uint8Array(a)[0] = 9;
  new Uint8Array(source)[1] = 9;
  expect(read(b)).toEqual([1, 2]);
  expect(read(await cache.get('rev1/a', load))).toEqual([1, 2]);
  expect(cache.diagnostics()).toMatchObject({ entries: 1, retainedBytes: 2, hits: 1, misses: 1, joins: 1, pending: 0 });
  cache.close();
});

test('LRU eviction respects both entry and byte limits and never mixes revisions', async () => {
  const cache = makeCache(), load = vi.fn(async () => bytes(1, 2));
  await cache.get('rev1/a', load);
  await cache.get('rev1/b', load);
  await cache.get('rev1/a', load);
  await cache.get('rev2/a', load);
  expect(cache.diagnostics()).toMatchObject({ entries: 2, retainedBytes: 4, evictions: 1 });
  await cache.get('rev1/a', load);
  expect(load).toHaveBeenCalledTimes(3);
  await cache.get('rev1/b', load);
  expect(load).toHaveBeenCalledTimes(4);
  await cache.get('rev3/a', async () => bytes(1, 2, 3));
  expect(cache.diagnostics()).toMatchObject({ entries: 1, retainedBytes: 3, evictions: 4 });
});

test('oversized bytes are served but not retained, and failures can be retried', async () => {
  const cache = makeCache(), oversized = vi.fn(async () => bytes(1, 2, 3, 4, 5));
  expect(read(await cache.get('large', oversized))).toEqual([1, 2, 3, 4, 5]);
  await cache.get('large', oversized);
  expect(oversized).toHaveBeenCalledTimes(2);
  await expect(cache.get('retry', async () => { throw Error('failed'); })).rejects.toThrow('failed');
  expect(read(await cache.get('retry', async () => bytes(7)))).toEqual([7]);
  expect(cache.diagnostics()).toMatchObject({ entries: 1, retainedBytes: 1, bypasses: 2, pending: 0 });
});

test('consumer cancellation is independent of shared producer and other consumers', async () => {
  const cache = makeCache(), consumer = new AbortController();
  let finish!: (value: ArrayBuffer) => void;
  let producerSignal: AbortSignal | undefined;
  const load = vi.fn((signal: AbortSignal) => {
    producerSignal = signal;
    return new Promise<ArrayBuffer>(resolve => { finish = resolve; });
  });
  const a = cache.get('rev/a', load, consumer.signal);
  const b = cache.get('rev/a', load);
  await Promise.resolve();
  const rejected = expect(a).rejects.toMatchObject({ name: 'AbortError' });
  consumer.abort();
  await rejected;
  expect(producerSignal?.aborted).toBe(false);
  finish(bytes(5));
  expect(read(await b)).toEqual([5]);
  expect(load).toHaveBeenCalledTimes(1);
  expect(cache.diagnostics()).toMatchObject({ entries: 1, pending: 0 });
});

test('pending admission is bounded while joins remain available; close fences late completion', async () => {
  const cache = new AssetByteCache({ maxEntries: 1, maxBytes: 4, maxPending: 1 });
  let finish!: (value: ArrayBuffer) => void;
  let producerSignal: AbortSignal | undefined;
  const load = vi.fn((signal: AbortSignal) => {
    producerSignal = signal;
    return new Promise<ArrayBuffer>(resolve => { finish = resolve; });
  });
  const a = cache.get('rev/a', load), b = cache.get('rev/a', load);
  await Promise.resolve();
  await expect(cache.get('rev/b', load)).rejects.toThrow('pending limit');
  const rejected = Promise.all([expect(a).rejects.toMatchObject({ name: 'AbortError' }), expect(b).rejects.toMatchObject({ name: 'AbortError' })]);
  cache.close();
  cache.close();
  await rejected;
  expect(producerSignal?.aborted).toBe(true);
  finish(bytes(1, 2));
  await Promise.resolve();
  await Promise.resolve();
  expect(cache.diagnostics()).toMatchObject({ entries: 0, retainedBytes: 0, pending: 0, closed: true, rejectedAdmissions: 1 });
  await expect(cache.get('rev/a', load)).rejects.toMatchObject({ name: 'AbortError' });
  expect(load).toHaveBeenCalledTimes(1);
});

test('pre-aborted requests do not start producers; invalid limits fail early', async () => {
  const cache = makeCache(), controller = new AbortController(), load = vi.fn(async () => bytes(1));
  controller.abort();
  await expect(cache.get('rev/a', load, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(load).not.toHaveBeenCalled();
  expect(() => new AssetByteCache({ maxEntries: -1, maxBytes: 4, maxPending: 1 })).toThrow(RangeError);
  expect(() => new AssetByteCache({ maxEntries: 1, maxBytes: 4, maxPending: 0 })).toThrow(RangeError);
});
