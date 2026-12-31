import { expect, test } from 'vitest';
import { ComputeProfile, timestampMilliseconds } from '../../gpu/compute/compute-profile.ts';

test('workload attribution separates submission, compile phases and encoded operations', () => {
  const p = new ComputeProfile();
  p.submitted('native:fur', 2); p.submitted('native:fur', 4); p.submitted('tsl:ocean', 0);
  p.compiled('compile:fur', 8, 12, true);
  p.compiled('compile:fur', 3, NaN, false);
  p.dispatch(false); p.dispatch(true); p.draw(false); p.draw(true);
  const r = p.report();
  expect(r.encoded).toEqual({ directDispatches: 1, indirectDispatches: 1, indirectDraws: 1, indexedIndirectDraws: 1 });
  expect(r.workloads.find(w => w.label === 'native:fur')).toMatchObject({ submissions: 2, cpuSubmission: { samples: 2, p50: 2, p95: 4 } });
  expect(r.workloads.find(w => w.label === 'compile:fur')).toMatchObject({ compilations: 1, compileFailures: 1,
    shaderDiagnostics: { samples: 2 }, pipelineCreation: { samples: 1, p50: 12 } });
});

test('labels and rolling samples are bounded and overflow is accounted for', () => {
  const p = new ComputeProfile();
  for (let i = 0; i < 40; i++) p.submitted('work-' + i, 1);
  p.submitted('x'.repeat(129), 2);
  for (let i = 1; i <= 150; i++) p.submitted('work-0', i);
  p.submitted('work-0', Infinity);
  const r = p.report();
  expect(r.workloads).toHaveLength(32);
  expect(r.overflow.submissions).toBe(9);
  expect(r.workloads[0]).toMatchObject({ submissions: 152, cpuSubmission: { samples: 120, p50: 90, p95: 144 } });
});

test('timestamp conversion preserves precision and rejects unusable deltas', () => {
  const start = 2n ** 63n;
  expect(timestampMilliseconds(start, start + 1_500_000n)).toBe(1.5);
  expect(timestampMilliseconds(start, start)).toBeNull();
  expect(timestampMilliseconds(start, start - 1n)).toBeNull();
  expect(timestampMilliseconds(0n, 2n ** 54n)).toBeNull();
});

test('persistent sampling explicitly accepts quantized zero without changing isolated probe policy', () => {
  const max = (1n << 64n) - 1n;
  expect(timestampMilliseconds(max, max)).toBeNull();
  expect(timestampMilliseconds(max, max, 'allow-quantized')).toBe(0);
  expect(timestampMilliseconds(max - 1_000_000n, max, 'allow-quantized')).toBe(1);
  expect(timestampMilliseconds(max, max + 1n, 'allow-quantized')).toBeNull();
  expect(timestampMilliseconds(-1n, 0n, 'allow-quantized')).toBeNull();
  expect(timestampMilliseconds(1n, 0n, 'allow-quantized')).toBeNull();
  expect(timestampMilliseconds(0n, 2n ** 54n, 'allow-quantized')).toBeNull();
});
