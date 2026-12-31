import type { Texture } from 'three';
import { expect, it } from 'vitest';
import { NOISE, slopeOf } from '../../tsl/noise.ts';

const bytes = (t: Texture) => (t.image as { data: Uint8Array }).data;

it('makes the slopes once, and leaves the noise as it was', () => {
  const image = NOISE.image, before = bytes(NOISE).slice(), slopes = slopeOf(NOISE);
  expect(NOISE.image).toBe(image); expect(bytes(NOISE)).toEqual(before);
  expect(slopeOf(NOISE)).toBe(slopes); expect(slopes.source).not.toBe(NOISE.source); expect(bytes(slopes)).not.toEqual(before);
  expect([slopes.wrapS, slopes.wrapT, slopes.magFilter, slopes.minFilter, slopes.anisotropy, slopes.generateMipmaps]).toEqual([NOISE.wrapS, NOISE.wrapT, NOISE.magFilter, NOISE.minFilter, NOISE.anisotropy, NOISE.generateMipmaps]);
});

it('slopes the way the noise goes up', () => {
  const size = (NOISE.image as { width: number }).width, h = bytes(NOISE), s = bytes(slopeOf(NOISE)), height = (x: number, y: number) => { const n = (((y + size) % size) * size + ((x + size) % size)) * 4; return h[n]! + h[n + 1]! * 0.05; };
  for (let n = 0; n < 500; n++) {
    const x = (n * 37) % size, y = (n * 91) % size, dx = height(x + 1, y) - height(x - 1, y), dy = height(x, y + 1) - height(x, y - 1), at = (y * size + x) * 4;
    if (Math.abs(dx) > 2) expect(Math.sign(s[at]! - 128)).toBe(Math.sign(dx)); if (Math.abs(dy) > 2) expect(Math.sign(s[at + 1]! - 128)).toBe(Math.sign(dy));
  }
});
