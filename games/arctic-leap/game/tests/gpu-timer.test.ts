import { expect, test } from 'vitest';
import { createGpuTimer, GpuTimer, type TimerBackend } from '../src/rendering/gpu-timer';

function fixture() {
  let next = 0, active: number | null = null, lost = false, busy = false, failCreate = false;
  const ready = new Map<number, number>(), deleted: number[] = [], read: number[] = [], samples: number[] = [];
  let disjointChecks: boolean[] = [];
  const backend: TimerBackend<number> = {
    create: () => failCreate ? null : ++next,
    begin: q => { if (active !== null) throw new Error('nested query'); active = q; },
    end: () => { if (active === null) throw new Error('no active query'); active = null; },
    available: q => ready.has(q),
    nanoseconds: q => { read.push(q); if (!ready.has(q)) throw new Error('blocking read'); return ready.get(q)!; },
    disjoint: () => disjointChecks.shift() ?? false,
    lost: () => lost,
    busy: () => busy,
    delete: q => { if (deleted.includes(q)) throw new Error('duplicate deletion'); deleted.push(q); },
  };
  const timer = new GpuTimer(backend, ms => samples.push(ms));
  return { timer, samples, ready, deleted, read,
    issue: () => { timer.begin(); timer.end(); },
    disjoint: (...checks: boolean[]) => { disjointChecks = checks; },
    lose: () => { lost = true; }, busy: () => { busy = true; }, fail: () => { failCreate = true; } };
}

test('reads only available completed queries and converts nanoseconds to milliseconds', () => {
  const f = fixture();
  f.issue(); f.issue(); f.timer.poll();
  expect(f.read).toEqual([]);
  f.ready.set(1, 2_500_000); f.timer.poll();
  expect(f.samples).toEqual([2.5]);
  expect(f.deleted).toEqual([1]);
  expect(f.timer.diagnostics().pending).toBe(1);
});

test('bounds outstanding queries and releases them on disposal', () => {
  const f = fixture();
  for (let i = 0; i < 30; i++) f.issue();
  expect(f.timer.diagnostics()).toMatchObject({ pending: 8, skipped: 22 });
  f.timer.dispose(); f.timer.dispose();
  expect(f.deleted).toHaveLength(8);
  expect(f.timer.diagnostics()).toMatchObject({ pending: 0, discarded: 8 });
});

test('disjoint before reading discards pending samples without reading results', () => {
  const f = fixture(); f.issue(); f.issue(); f.ready.set(1, 10);
  f.disjoint(true); f.timer.poll();
  expect(f.read).toEqual([]);
  expect(f.samples).toEqual([]);
  expect(f.timer.diagnostics()).toMatchObject({ pending: 0, discarded: 2, disjoint: 1 });
  f.issue(); f.ready.set(3, 1_000_000); f.timer.poll();
  expect(f.samples).toEqual([1]);
});

test('disjoint during retrieval rejects the whole batch and remaining queries', () => {
  const f = fixture(); f.issue(); f.issue(); f.ready.set(1, 1_000_000);
  f.disjoint(false, true); f.timer.poll();
  expect(f.read).toEqual([1]);
  expect(f.samples).toEqual([]);
  expect(f.deleted).toEqual([1, 2]);
  expect(f.timer.diagnostics()).toMatchObject({ discarded: 2, pending: 0, disjoint: 1 });
});

test('context loss abandons queries without reading or deleting invalid handles', () => {
  const f = fixture(); f.issue(); f.timer.begin(); f.lose(); f.timer.end(); f.timer.poll(); f.timer.dispose();
  expect(f.samples).toEqual([]);
  expect(f.deleted).toEqual([]);
  expect(f.timer.diagnostics()).toMatchObject({ status: 'context-lost', pending: 0, discarded: 2 });
});

test('skips foreign active queries and allocation failures', () => {
  const a = fixture(); a.busy(); a.issue();
  const b = fixture(); b.fail(); b.issue();
  for (const f of [a, b]) expect(f.timer.diagnostics()).toMatchObject({ pending: 0, skipped: 1 });
});

test('invalid elapsed values never enter the timing distribution', () => {
  const f = fixture(); f.issue(); f.issue(); f.issue();
  f.ready.set(1, NaN); f.ready.set(2, -1); f.ready.set(3, 2_000_000);
  f.timer.poll();
  expect(f.samples).toEqual([2]);
  expect(f.timer.diagnostics().discarded).toBe(2);
});

test('unsupported extension never allocates or fabricates a timing sample', () => {
  const samples: number[] = [];
  const gl = { getExtension: () => null } as unknown as WebGL2RenderingContext;
  expect(createGpuTimer(gl, ms => samples.push(ms))).toBeNull();
  expect(samples).toEqual([]);
});
