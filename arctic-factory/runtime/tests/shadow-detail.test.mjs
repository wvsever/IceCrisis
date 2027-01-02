import assert from 'node:assert/strict';
import test from 'node:test';
import { closeViewSplits } from '../src/shadow-detail.js';

const legacy = [0.2, 72, 300, 1800, 12000];

test('close cameras tighten the first cascade while leaving distant boundaries intact', () => {
  for (const [distance, end] of [[5, 12], [8, 12], [13, 19.5], [26, 39]]) {
    const result = closeViewSplits(legacy, distance);
    assert.deepEqual(result, [0.2, end, 300, 1800, 12000]);
    assert.ok(distance < end - 0.12 * (end - result[0]));
  }
  assert.deepEqual(legacy, [0.2, 72, 300, 1800, 12000]);
});

test('wide views and missing or invalid target distances retain the original split values', () => {
  for (const distance of [55, 162, 5980, undefined, NaN, Infinity, -1, 0]) {
    assert.deepEqual(closeViewSplits(legacy, distance), legacy);
  }
});

test('short view volumes and large near planes preserve monotonic splits', () => {
  for (const splits of [[0.2, 2, 4], [10, 25, 50, 100], [0.2, 5]]) {
    const result = closeViewSplits(splits, 1);
    assert.ok(result.every((v, i) => !i || v > result[i - 1]));
    assert.ok(result[1] <= splits[1]);
    assert.deepEqual(result.slice(2), splits.slice(2));
  }
});
