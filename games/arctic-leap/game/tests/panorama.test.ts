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
