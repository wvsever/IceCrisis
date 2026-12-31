import { expect, test } from 'vitest';
import { AURORA, DAYLIGHT } from '../src/rendering/light';

test('only the night has light of its own for fish and marks', () => {
  expect(DAYLIGHT.night).toBeUndefined();
  expect(AURORA.night!.shimmer).toBeGreaterThan(0);
  expect(AURORA.night!.marks).toBeGreaterThan(1);
});
