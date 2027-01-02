import test from 'node:test';
import assert from 'node:assert/strict';
import { benchmarkArguments, pairedOrder, compareTimings, pixelDifference } from '../tools/benchmark-capture.mjs';
import { encodePng } from '../tools/png.mjs';

const base = ['--package', '/tmp/package', '--out', '/tmp/out', '--scene-revision', 'r-' + 'a'.repeat(32),
  '--cases', 'office-front:clear-daylight,office-west:clear-daylight'];

test('benchmark limits, defaults and alternating order', () => {
  const options = benchmarkArguments(base);
  assert.equal(options.pairs, 2);
  assert.equal(options.size, '960x540');
  assert.deepEqual(pairedOrder(0), ['isolated', 'shared-scene']);
  assert.deepEqual(pairedOrder(1), ['shared-scene', 'isolated']);
  for (const args of [['--pairs', '4'], ['--hardware', 'true'], ['--size', '4000x2000'], ['--timeout', '0'],
    ['--cases', 'x:y'], ['--pairs', '1', '--pairs', '2']]) assert.throws(() => benchmarkArguments([...base, ...args]));
});

test('paired speedup is measured from positive wall times, including regressions', () => {
  const arm = total => ({ timingsMs: { total } });
  assert.deepEqual(compareTimings(arm(200), arm(100)), { isolatedMs: 200, sharedMs: 100, savedMs: 100,
    speedup: 2, reductionPercent: 50 });
  assert.equal(compareTimings(arm(100), arm(200)).reductionPercent, -100);
  assert.throws(() => compareTimings(arm(0), arm(100)));
});

test('pixel comparison is distinct from PNG byte comparison', () => {
  const a = encodePng(1, 1, 3, new Uint8Array([0, 10, 20]));
  const b = encodePng(1, 1, 3, new Uint8Array([0, 10, 23]));
  assert.equal(pixelDifference(a, a).identicalPixels, true);
  assert.deepEqual(pixelDifference(a, b), { identicalBytes: false, identicalPixels: false,
    meanAbsoluteChannelError: 1, changedChannelFraction: 1 / 3, maximumChannelError: 3 });
  assert.throws(() => pixelDifference(a, encodePng(2, 1, 3, new Uint8Array(6))));
});
