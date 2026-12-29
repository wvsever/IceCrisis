import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import { describe, expect, test } from 'vitest';
import { reliefTexture } from '../src/rendering/snow-pattern';

describe('VQ-06 shared snow relief', () => {
  test.each([32, 64])('bounded deterministic grain at %i texels', size => {
    const ridges = reliefTexture(size, false), snow = reliefTexture(size), repeat = reliefTexture(size);
    try {
      const a = ridges.image.data as Uint8Array;
      const b = snow.image.data as Uint8Array;
      expect(b).toEqual(repeat.image.data);
      let changedHeight = 0, changedSlope = 0, maxHeightDelta = 0;
      for (let i = 0; i < b.length; i += 4) {
        const heightDelta = Math.abs(b[i + 2]! - a[i + 2]!);
        maxHeightDelta = Math.max(maxHeightDelta, heightDelta);
        if (heightDelta) changedHeight++;
        if (b[i] !== a[i] || b[i + 1] !== a[i + 1]) changedSlope++;
        expect(b[i + 3]).toBe(255);
      }
      expect(changedHeight).toBeGreaterThan(size * size / 4);
      expect(changedSlope).toBeGreaterThan(size * size / 4);
      // 0.18 ridge RMS / 2.6 height normalization, quantized to 8 bits.
      expect(maxHeightDelta).toBeLessThanOrEqual(10);
      expect(snow.wrapS).toBe(RepeatWrapping);
      expect(snow.wrapT).toBe(RepeatWrapping);
      expect(snow.magFilter).toBe(LinearFilter);
      expect(snow.minFilter).toBe(LinearMipmapLinearFilter);
      expect(snow.generateMipmaps).toBe(true);
      expect(b.length).toBe(size * size * 4);
    } finally {
      ridges.dispose(); snow.dispose(); repeat.dispose();
    }
  });

  test('rejects invalid relief dimensions before allocation', () => {
    for (const size of [0, 7, 8.5, NaN, Infinity]) expect(() => reliefTexture(size)).toThrow(RangeError);
  });
});
