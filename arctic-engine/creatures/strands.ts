import { Data3DTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { next, randomOf } from '../core/random.ts';

/** Edge of the repeating cube of hair, in metres and in texels. */
export const STRAND_TILE = 0.048, STRAND_TEXELS = 128;
/** Hairs and tufts along one edge of the cube. */
const HAIRS = 40, TUFTS = 5;

/** A repeating cube four times as fine, with even steps between the given texels. */
function enlarge(values: Float32Array, edge: number): Float32Array {
  // One direction after the other; each pass moves the next direction to the front.
  for (let pass = 0; pass < 3; pass++) {
    const finer = new Float32Array(values.length * 4), rest = values.length / edge;
    for (let row = 0; row < rest; row++) for (let i = 0; i < edge; i++) {
      const here = values[row * edge + i]!, step = (values[row * edge + ((i + 1) % edge)]! - here) / 4;
      for (let part = 0; part < 4; part++) finer[(i * 4 + part) * rest + row] = here + step * part;
    }
    values = finer;
  }
  return values;
}

/**
 * A repeating cube of hair, cut by the skin: every ball in it is one hair (or one tuft) where the skin passes through.
 * Red: how high the hair rooted here still reaches, 0 to 1. Green: its square, so that smaller versions of the picture know how uneven the hair is.
 * Blue: 1 in the middle of a tuft, 0 between tufts. Alpha: a shade that differs from tuft to tuft.
 */
export function strandField(size = STRAND_TEXELS, hairs = HAIRS, tufts = TUFTS): Uint8Array {
  const seed = randomOf(1907), random = () => next(seed), data = new Uint8Array(size ** 3 * 4), reach = new Float32Array(size ** 3);
  /** Visits the texels of a cube with `edge` texels (a power of two) that lie in a ball around a jittered point of each cell. */
  const balls = (edge: number, count: number, radius: number, visit: (texel: number, inside: number, ball: number) => void) => {
    const cell = edge / count, r = radius * cell, wrap = edge - 1;
    for (let n = 0; n < count ** 3; n++) {
      const x = ((n % count) + random()) * cell, y = ((Math.floor(n / count) % count) + random()) * cell, z = (Math.floor(n / count ** 2) + random()) * cell;
      for (let k = Math.ceil(z - r); k <= z + r; k++) for (let j = Math.ceil(y - r); j <= y + r; j++) {
        const left = r * r - (j - y) ** 2 - (k - z) ** 2, row = ((k & wrap) * edge + (j & wrap)) * edge;
        if (left <= 0) continue;
        const half = Math.sqrt(left);
        for (let i = Math.ceil(x - half); i <= x + half; i++) visit(row + (i & wrap), (left - (i - x) * (i - x)) / (r * r), n);
      }
    }
  };
  const lengths = Float32Array.from({ length: hairs ** 3 }, () => {
    // A thick undercoat and, among it, a few much longer guard hairs.
    const r = random();
    return r < 0.8 ? 0.36 + 0.4 * r : 0.62 + 0.38 * random();
  });
  // The square root makes a hair keep its thickness for most of its length and then run to a point.
  balls(size, hairs, 0.86, (texel, inside, hair) => { reach[texel] = Math.max(reach[texel]!, lengths[hair]! * Math.sqrt(Math.min(1, inside * 1.7))); });

  // Tufts are large and smooth, so a coarse cube is enough for them.
  const coarse = size / 4, best = new Float32Array(coarse ** 3), second = new Float32Array(coarse ** 3), shade = new Float32Array(coarse ** 3), shades = Float32Array.from({ length: tufts ** 3 }, () => random());
  balls(coarse, tufts, 1.5, (texel, inside, tuft) => {
    if (inside > best[texel]!) { second[texel] = best[texel]!; best[texel] = inside; shade[texel] = shades[tuft]!; } else if (inside > second[texel]!) second[texel] = inside;
  });
  const middle = best.map((b, i) => Math.min(1, (b - second[i]!) * 1.6)), tone = shade.map((s, i) => 0.5 + (s - 0.5) * Math.min(1, middle[i]! * 3));
  const middles = enlarge(middle, coarse), tones = enlarge(tone, coarse);
  for (let i = 0; i < reach.length; i++) {
    const r = Math.max(reach[i]!, 0.22);
    data[i * 4] = r * 255;
    data[i * 4 + 1] = r * r * 255;
    data[i * 4 + 2] = middles[i]! * 255;
    data[i * 4 + 3] = tones[i]! * 255;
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
