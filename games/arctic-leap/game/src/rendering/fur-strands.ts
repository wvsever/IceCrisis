import { Data3DTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { createRandom } from '../simulation/math';

/** Edge of the repeating cube of hair, in metres and in texels. */
export const STRAND_TILE = 0.048, STRAND_TEXELS = 128;
/** Hairs and tufts along one edge of the cube. */
const HAIRS = 40, TUFTS = 5;

/**
 * A repeating cube of hair, cut by the skin: every ball in it is one hair (or one tuft) where the skin passes through.
 * Red: how high the hair rooted here still reaches, 0 to 1. Green: its square, so that smaller versions of the picture know how uneven the hair is.
 * Blue: 1 in the middle of a tuft, 0 between tufts. Alpha: a shade that differs from tuft to tuft.
 */
export function strandField(size = STRAND_TEXELS, hairs = HAIRS, tufts = TUFTS): Uint8Array {
  const random = createRandom(1907), reach = new Float32Array(size ** 3), data = new Uint8Array(size ** 3 * 4);
  const wrap = (i: number) => ((i % size) + size) % size;
  /** Visits the texels in a ball around a jittered point of each cell. */
  const balls = (count: number, radius: number, visit: (texel: number, inside: number, ball: number) => void) => {
    const cell = size / count, r = radius * cell;
    for (let n = 0; n < count ** 3; n++) {
      const x = ((n % count) + random()) * cell, y = ((Math.floor(n / count) % count) + random()) * cell, z = (Math.floor(n / count ** 2) + random()) * cell;
      for (let k = Math.ceil(z - r); k <= z + r; k++) for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++) {
        const d2 = ((i - x) ** 2 + (j - y) ** 2 + (k - z) ** 2) / (r * r);
        if (d2 < 1) visit((wrap(k) * size + wrap(j)) * size + wrap(i), 1 - d2, n);
      }
    }
  };
  const lengths = Float32Array.from({ length: hairs ** 3 }, () => {
    // A thick undercoat and, among it, a few much longer guard hairs.
    const r = random();
    return r < 0.8 ? 0.36 + 0.4 * r : 0.62 + 0.38 * random();
  });
  // The square root makes a hair keep its thickness for most of its length and then run to a point.
  balls(hairs, 0.86, (texel, inside, hair) => { reach[texel] = Math.max(reach[texel]!, lengths[hair]! * Math.min(1, inside * 1.7) ** 0.5); });
  const best = new Float32Array(size ** 3), second = new Float32Array(size ** 3), shade = new Float32Array(size ** 3), shades = Float32Array.from({ length: tufts ** 3 }, () => random());
  balls(tufts, 1.5, (texel, inside, tuft) => {
    if (inside > best[texel]!) { second[texel] = best[texel]!; best[texel] = inside; shade[texel] = shades[tuft]!; } else if (inside > second[texel]!) second[texel] = inside;
  });
  for (let i = 0; i < reach.length; i++) {
    const r = Math.max(reach[i]!, 0.22), middle = Math.min(1, (best[i]! - second[i]!) * 1.6);
    data.set([r * 255, r * r * 255, middle * 255, (0.5 + (shade[i]! - 0.5) * Math.min(1, middle * 3)) * 255], i * 4);
  }
  return data;
}

export function strandTexture(): Data3DTexture {
  const texture = new Data3DTexture(strandField(), STRAND_TEXELS, STRAND_TEXELS, STRAND_TEXELS);
  texture.format = RGBAFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
