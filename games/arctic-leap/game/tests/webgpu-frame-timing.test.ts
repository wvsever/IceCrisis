import { expect, test } from 'vitest';
import { WebGPUFrameTiming } from '../src/rendering/webgpu-frame-timing';

test('unsupported timestamps never masquerade as queue or CPU timing', () => {
  const t = new WebGPUFrameTiming();
  expect(t.report().timestamp.status).toBe('unknown');
  t.capability(false);
  t.cpuSubmission(2);
  t.queueFence(15);
  t.queryStarted();
  t.queryFinished(9);
  const r = t.report();
  expect(r.timestamp.status).toBe('unsupported');
  expect(r.timestamp.elapsed.samples).toBe(0);
  expect(r.timestamp.pending).toBe(0);
  expect(r.cpuSubmission.p50).toBe(2);
  expect(r.queueFence.p50).toBe(15);
});

test('delayed, failed and invalid timestamp samples remain distinct', () => {
  const t = new WebGPUFrameTiming();
  t.capability(true);
  for (let i = 0; i < 5; i++) t.queryStarted();
  expect(t.report().timestamp).toMatchObject({ status: 'awaiting-samples', pending: 5 });
  for (const ms of [undefined, NaN, 0, -1, 8]) t.queryFinished(ms);
  expect(t.report().timestamp).toEqual({ status: 'available', pending: 0, discarded: 4,
    elapsed: { samples: 1, p50: 8, p95: 8, p99: 8 } });
});

test('bounded independent rolling distributions exclude invalid measurements', () => {
  const t = new WebGPUFrameTiming();
  t.capability(true);
  for (let i = 1; i <= 700; i++) {
    t.cpuSubmission(i);
    t.queueFence(i * 2);
    t.queryStarted();
    t.queryFinished(i * 3);
  }
  t.cpuSubmission(Infinity);
  t.queueFence(-1);
  const r = t.report();
  expect(r.cpuSubmission).toEqual({ samples: 600, p50: 400, p95: 670, p99: 694 });
  expect(r.queueFence.p95).toBe(1340);
  expect(r.timestamp.elapsed.p99).toBe(2082);
  expect(r.timestamp.pending).toBe(0);
});

test('pass queries settle independently of aggregate timing and other passes', async () => {
  const t = new WebGPUFrameTiming();
  t.capability(true);
  let resolve!: (value: { delta: number }) => void;
  t.observePass('mirror', new Promise(r => { resolve = r; }), () => true);
  t.observePass('scene', Promise.reject(new Error('query failed')), () => true);
  expect(t.report().renderPasses.mirror.pending).toBe(1);
  await Promise.resolve();
  expect(t.report().renderPasses.scene).toMatchObject({ pending: 0, discarded: 1, elapsed: { samples: 0 } });
  resolve({ delta: 3 });
  await Promise.resolve();
  expect(t.report().renderPasses.mirror).toEqual({ status: 'available', pending: 0, discarded: 0,
    elapsed: { samples: 1, p50: 3, p95: 3, p99: 3 } });
  expect(t.report().timestamp.elapsed.samples).toBe(0);
});

test('unsupported, invalid and retired pass samples do not become GPU timings', async () => {
  const t = new WebGPUFrameTiming();
  expect(t.report().renderPasses.scene.status).toBe('unknown');
  t.capability(false);
  t.observePass('scene', Promise.resolve({ delta: 5 }), () => true);
  expect(t.report().renderPasses.scene.status).toBe('unsupported');
  t.capability(true);
  for (const delta of [0, -1, NaN, Infinity]) {
    t.observePass('scene', Promise.resolve({ delta }), () => true);
  }
  t.observePass('scene', Promise.resolve(null), () => true);
  t.observePass('scene', Promise.resolve({ delta: 5 }), () => false);
  await Promise.resolve();
  expect(t.report().renderPasses.scene).toMatchObject({ status: 'awaiting-samples', pending: 0, discarded: 6,
    elapsed: { samples: 0 } });
  expect(t.report().renderPasses.mirror.discarded).toBe(0);
});

test('individual pass distributions are bounded and independent', async () => {
  const t = new WebGPUFrameTiming();
  t.capability(true);
  for (let i = 1; i <= 700; i++) t.observePass('scene', Promise.resolve({ delta: i }), () => true);
  t.observePass('mirror', Promise.resolve({ delta: 2 }), () => true);
  await Promise.resolve();
  expect(t.report().renderPasses.scene.elapsed).toEqual({ samples: 600, p50: 400, p95: 670, p99: 694 });
  expect(t.report().renderPasses.mirror.elapsed).toEqual({ samples: 1, p50: 2, p95: 2, p99: 2 });
});
