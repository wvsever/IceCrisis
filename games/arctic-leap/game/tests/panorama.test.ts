import { expect, test } from 'vitest';
import { paintHorizon } from '../src/rendering/panorama';
import { DAYLIGHT } from '../src/rendering/light';
import { decorate } from '../src/world/decoration';
import { generateCourse } from '../src/world/generate';

const columns = 2048;

test.each([1, 2, 3])('the painted land of course %i has no upright seam', (seed) => {
  const { horizon } = decorate(generateCourse(seed)), { data, width, height } = paintHorizon(horizon, columns).image as { data: Uint8Array; width: number; height: number };
  /** Average difference between a column of the picture and the next one. */
  const step = (c: number) => {
    let sum = 0;
    for (let y = 0; y < height; y++) for (let n = 0; n < 4; n++) sum += Math.abs(data[(y * width + (c % width)) * 4 + n]! - data[(y * width + ((c + 1) % width)) * 4 + n]!);
    return sum / height / 4;
  };
  const sorted = Array.from({ length: width }, (_, c) => step(c)).sort((a, b) => a - b), usual = sorted[Math.floor(width * 0.98)]!;
  // Where the drawing folds, closes or turns its light: the quiet direction, the sun, the first column, and what lies opposite.
  const sun = Math.atan2(DAYLIGHT.sun.direction.x, DAYLIGHT.sun.direction.z);
  for (const heading of [0, horizon.calm, horizon.calm + Math.PI, sun, sun + Math.PI]) {
    const at = Math.round(((heading / (2 * Math.PI) + 2) % 1) * width) + width;
    for (const c of [at - 2, at - 1, at]) expect(step(c)).toBeLessThanOrEqual(usual);
  }
});

test('a glacier front adds deterministic local relief without changing panorama dimensions', () => {
  const { horizon } = decorate(generateCourse(17));
  const open = { ...horizon, glaciers: [], headlands: [] };
  const glacier = { ...open, glaciers: [{ bearing: 0, half: 0.6 }] };
  const plain = paintHorizon(open, columns), first = paintHorizon(glacier, columns), second = paintHorizon(glacier, columns);
  try {
    const a = first.image as { data: Uint8Array; width: number; height: number };
    const b = plain.image as typeof a, c = second.image as typeof a;
    expect([a.width, a.height]).toEqual([columns, columns / 32]);
    expect(a.data).toEqual(c.data);
    // Compare the low-elevation coastline within the added glacier arc, away from its tapered ends.
    let changed = 0, outside = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < columns; x++) {
      const i = (y * columns + x) * 4;
      const different = a.data.subarray(i, i + 4).some((value, n) => value !== b.data[i + n]);
      if (different && (x < columns / 20 || x >= columns * 19 / 20)) changed++;
      if (different && x >= columns / 4 && x < columns * 3 / 4) outside++;
    }
    expect(changed).toBeGreaterThan(0);
    expect(outside).toBe(0);
  } finally {
    plain.dispose(); first.dispose(); second.dispose();
  }
});
