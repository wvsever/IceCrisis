import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, Vector4 } from 'three';
import { createRandom } from '../simulation/math';

export interface SnowPattern {
  readonly place: Vector4;
  readonly seam: Vector4;
}

/** One cosmetic random stream; the authoritative course generator is never consumed. */
export function snowPatterns(seed: number, count: number): SnowPattern[] {
  const random = createRandom(seed ^ 0x5e0);
  return Array.from({ length: count }, () => {
    const wind = random() * 2 * Math.PI;
    const place = new Vector4(random(), random(), Math.sin(wind), Math.cos(wind));
    const seam = new Vector4(random() * Math.PI, 2.6 * random() - 1.3, 0.004 + 0.009 * random() ** 2, 0.2 + 0.6 * random());
    return { place, seam };
  });
}

/** Periodic, isotropic value noise, separate from the wind-ridge random stream.
 * The smooth interpolation and toroidal lattice avoid discontinuities at tile
 * boundaries. At least four texels per cell leave room for filtered gradients.
 */
function grainField(cells: number, seed: number) {
  const random = createRandom(seed);
  const values = Float32Array.from({ length: cells * cells }, () => random() * 2 - 1);
  const at = (x: number, y: number) => values[((y + cells) % cells) * cells + ((x + cells) % cells)]!;
  const ease = (v: number) => v * v * (3 - 2 * v);
  return (u: number, v: number) => {
    const x = u * cells, y = v * cells, ix = Math.floor(x), iy = Math.floor(y);
    const sx = ease(x - ix), sy = ease(y - iy);
    const a = at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx;
    const b = at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx;
    return a * (1 - sy) + b * sy;
  };
}

/** Shared wind relief (RG slopes, B height, opaque A). Granular detail is a
 * bounded, mipmapped height perturbation, not an emissive or displaced surface.
 * Pass false for a ridge-only diagnostic control at the same resolution.
 */
export function reliefTexture(size = 256, granular = true): DataTexture {
  if (!Number.isInteger(size) || size < 8) throw new RangeError('Snow relief requires an integer size of at least 8');
  const random = createRandom(77), height = new Float32Array(size * size);
  for (let n = 0; n < 60; n++) {
    const angle = random() * 2 * Math.PI, k = 1 + 26 * random() ** 1.8, a = Math.round(Math.cos(angle) * k), b = Math.round(Math.sin(angle) * k), phase = random() * 2 * Math.PI;
    // Keep the ridge spectrum resolvable even in reduced diagnostic textures.
    if ((!a && !b) || Math.max(Math.abs(a), Math.abs(b)) > size / 4) continue;
    const strength = Math.hypot(a, b) ** -1.15;
    // Pointed crests: snow is cut by the wind, not rolled.
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x]! += strength * (1 - Math.abs(Math.sin(Math.PI * (a * x + b * y) / size + phase)) * 1.571);
  }
  const deviation = Math.sqrt(height.reduce((sum, v) => sum + v * v, 0) / height.length) || 1;
  const data = new Uint8Array(size * size * 4);
  // Two independent small-scale bands break up the coherent pointed ridges.
  // Keep the combined perturbation within 0.18 of the ridge RMS height so
  // broad drift/bridge masks retain their character. No extra texture fetches.
  if (granular) {
    const coarse = grainField(Math.min(32, Math.floor(size / 8)), 0x5a10);
    const fine = grainField(Math.min(64, Math.floor(size / 4)), 0x5a11);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      height[i]! += deviation * (0.12 * coarse(x / size, y / size) + 0.06 * fine(x / size, y / size));
    }
  }
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]! / deviation;
  const pack = (v: number) => Math.min(255, Math.max(0, Math.round((v * 0.5 + 0.5) * 255)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
    data.set([pack((at(x + 1, y) - at(x - 1, y)) * 1.6), pack((at(x, y + 1) - at(x, y - 1)) * 1.6), pack(at(x, y) / 2.6), 255], (y * size + x) * 4);
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

