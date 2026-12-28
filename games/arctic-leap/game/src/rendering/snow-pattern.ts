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

/** Repeating relief of wind-blown snow: slopes (red, green) and height (blue), from seeded random waves. */
export function reliefTexture(size = 256): DataTexture {
  const random = createRandom(77), height = new Float32Array(size * size);
  for (let n = 0; n < 60; n++) {
    const angle = random() * 2 * Math.PI, k = 1 + 26 * random() ** 1.8, a = Math.round(Math.cos(angle) * k), b = Math.round(Math.sin(angle) * k), phase = random() * 2 * Math.PI;
    if (!a && !b) continue;
    const strength = Math.hypot(a, b) ** -1.15;
    // Pointed crests: snow is cut by the wind, not rolled.
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x]! += strength * (1 - Math.abs(Math.sin(Math.PI * (a * x + b * y) / size + phase)) * 1.571);
  }
  const deviation = Math.sqrt(height.reduce((sum, v) => sum + v * v, 0) / height.length), data = new Uint8Array(size * size * 4);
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

