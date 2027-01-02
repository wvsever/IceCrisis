import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, Vector4 } from 'three';
import { createRandom } from '../simulation/math';

export interface SnowPattern {
  readonly place: Vector4;
  readonly seam: Vector4;
  /** What has happened to this floe, each 0 to 1: swept bare by the wind, soiled, washed by the sea along the rim, and how blue or grey its ice is. */
  readonly past: Vector4;
}

/**
 * The wind packs snow in layers and cuts them off again. Both renderers cut the same height, drift and broad waves together, at the same three places.
 * The cuts divide what occurs into about equal parts, so every floe has hard snow, soft snow and steps between them.
 */
export const SNOW_LAYERS = { /** How often the pattern of each repeats in a metre, across the wind and along it. Much further drawn out than this it is a brush stroke, not a drift. */ across: { broad: [0.10, 0.13], drift: [0.43, 0.29] }, drift: 0.72, cuts: [0.40, 0.51, 0.64], soft: [0.35, 0.35, 0.30], edge: 0.024, slope: 5 } as const;

/**
 * Kinds of floe as wind, dirt and sea leave them behind. Each has a middle value; the floe itself strays from it.
 * Ice is either bare in broad lanes or not at all: a single small patch looks like a puddle or a hole.
 */
const PASTS = {
  fresh: [0, 0, 0.1], drifted: [0.87, 0, 0.3], swept: [0.94, 0, 0.2], soiled: [0, 0.9, 0.5], washed: [0, 0, 1],
} as const;
export type Past = keyof typeof PASTS;

/** The kinds in the order of the course. All of them come by before one returns, and never the same one twice in a row. */
export function pastsOf(seed: number, count: number): Past[] {
  const random = createRandom(seed ^ 0xf10e), out: Past[] = [];
  while (out.length < count) {
    const round = Object.keys(PASTS) as Past[];
    for (let i = round.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [round[i], round[j]] = [round[j]!, round[i]!]; }
    if (round[0] === out.at(-1)) round.push(round.shift()!);
    out.push(...round);
  }
  return out.slice(0, count);
}

/** One cosmetic random stream; the authoritative course generator is never consumed. */
export function snowPatterns(seed: number, count: number): SnowPattern[] {
  const random = createRandom(seed ^ 0x5e0), pasts = pastsOf(seed, count), stray = createRandom(seed ^ 0x9a57);
  return Array.from({ length: count }, (_, i) => {
    const wind = random() * 2 * Math.PI;
    const place = new Vector4(random(), random(), Math.sin(wind), Math.cos(wind));
    const seam = new Vector4(random() * Math.PI, 2.6 * random() - 1.3, 0.004 + 0.009 * random() ** 2, 0.2 + 0.6 * random());
    const [bare, dirt, wash] = PASTS[pasts[i]!].map((v) => Math.min(1, Math.max(0, v && v + (stray() - 0.5) * 0.1))) as [number, number, number];
    return { place, seam, past: new Vector4(bare, dirt, wash, stray()) };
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
  const random = createRandom(77), height = new Float32Array(size * size), crest = new Float64Array(size);
  for (let n = 0; n < 60; n++) {
    const angle = random() * 2 * Math.PI, k = 1 + 26 * random() ** 1.8, a = Math.round(Math.cos(angle) * k), b = Math.round(Math.sin(angle) * k), phase = random() * 2 * Math.PI;
    // Keep the ridge spectrum resolvable even in reduced diagnostic textures.
    if ((!a && !b) || Math.max(Math.abs(a), Math.abs(b)) > size / 4) continue;
    const strength = Math.hypot(a, b) ** -1.15;
    // Pointed crests: snow is cut by the wind, not rolled.
    // The wave repeats after `size` steps, so one crest serves the whole tile.
    for (let step = 0; step < size; step++) crest[step] = strength * (1 - Math.abs(Math.sin(Math.PI * step / size + phase)) * 1.571);
    const right = (a + size) % size, down = (b + size) % size;
    for (let y = 0; y < size; y++) for (let x = 0, step = (down * y) % size; x < size; x++) {
      height[y * size + x]! += crest[step]!;
      step += right;
      if (step >= size) step -= size;
    }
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
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    data[i] = pack((at(x + 1, y) - at(x - 1, y)) * 1.6);
    data[i + 1] = pack((at(x, y + 1) - at(x, y - 1)) * 1.6);
    data[i + 2] = pack(at(x, y) / 2.6);
    data[i + 3] = 255;
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

