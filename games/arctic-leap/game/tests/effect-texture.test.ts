import { describe, expect, test } from 'vitest';
import { spriteTexture } from '../src/rendering/effects/texture';

describe('VQ-09 shared snow compression texture', () => {
  test.each([64, 128])('five separate toes, heel and shallow fur imprint at %i pixels', size => {
    const texture = spriteTexture(size);
    try {
      const data = texture.image.data;
      if (!(data instanceof Uint8Array)) throw new Error('Expected populated RGBA byte texture');
      const alpha = (u: number, v: number) => {
        const x = Math.floor((u + 1) * size / 2), y = Math.floor((v + 1) * size / 2);
        return data[(y * size + x) * 4 + 3]!;
      };
      for (const [x, y] of [[-0.56, 0.21], [-0.32, 0.43], [-0.05, 0.51], [0.23, 0.46], [0.49, 0.30]] as const) {
        expect(alpha(x, y)).toBeGreaterThan(200);
      }
      for (const [x, y] of [[-0.44, 0.32], [-0.185, 0.47], [0.09, 0.485], [0.36, 0.38]] as const) {
        expect(alpha(x, y)).toBeLessThan(110);
      }
      expect(alpha(0, -0.23)).toBeGreaterThan(200);
      expect(alpha(0, 0.14)).toBeGreaterThan(25);
      expect(alpha(0, 0.14)).toBeLessThan(100);
      expect(alpha(-0.0535, 0.74)).toBeGreaterThan(95);
      // Alpha must be zero on the texture perimeter, even with repeat wrapping.
      for (let i = 0; i < size; i++) {
        for (const [x, y] of [[i, 0], [i, size - 1], [0, i], [size - 1, i]]) {
          expect(data[(y! * size + x!) * 4 + 3]).toBe(0);
        }
      }
      expect(data.length).toBe(size * size * 4);
      expect(texture.generateMipmaps).toBe(true);
    } finally { texture.dispose(); }
  });

  test('the complete packed texture is deterministic', () => {
    const a = spriteTexture(), b = spriteTexture();
    try { expect(a.image.data).toEqual(b.image.data); }
    finally { a.dispose(); b.dispose(); }
  });
});
