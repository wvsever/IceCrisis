import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hazeExtinctionRgb } from '../src/haze-extinction.js';

test('snowstorm extinction is spectrally neutral at every optical depth', () => {
  const rgb = hazeExtinctionRgb('snowstorm');
  assert.deepEqual(rgb, [1, 1, 1]);
  for (const tau of [0, 0.1, 1, 3, 10, 100]) {
    assert.deepEqual(rgb.map(k => Math.exp(-k * tau)), Array(3).fill(Math.exp(-tau)));
  }
});

test('existing weather keeps the original spectral extinction', () => {
  for (const weather of [undefined, 'clear', 'overcast', 'ground-fog', 'coastal-fog', 'mountain-mist']) {
    assert.deepEqual(hazeExtinctionRgb(weather), [0.82, 0.98, 1.22]);
  }
});
