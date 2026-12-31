import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import { createRandom } from '../../simulation/math';

/** Smooth repeating noise, 0..1. */
export function noise(size: number, cells: number, random: () => number): Float32Array {
  const grid = Float32Array.from({ length: cells * cells }, random), out = new Float32Array(size * size), ease = (f: number) => f * f * (3 - 2 * f);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * cells, v = (y / size) * cells, i = Math.floor(u), j = Math.floor(v), f = ease(u - i), g = ease(v - j);
    const at = (a: number, b: number) => grid[((b % cells) * cells) + (a % cells)]!;
    out[y * size + x] = (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
  }
  return out;
}

/** Five toes on an arcing forefoot, mirrored by the print pass for the other paw. */
const TOES = [
  [-0.56, 0.21, 0.13, 0.15], [-0.32, 0.43, 0.13, 0.16],
  [-0.05, 0.51, 0.14, 0.17], [0.23, 0.46, 0.13, 0.16],
  [0.49, 0.30, 0.13, 0.15],
] as const;

/** One texture for every sprite. Red: a drop. Green: a ragged puff. Blue: a cloudy pattern for foam. Alpha: the depth of a paw print. */
export function spriteTexture(size = 128): DataTexture {
  const random = createRandom(97), data = new Uint8Array(size * size * 4);
  const layers = [4, 8, 16, 32].map((cells) => noise(size, cells, random));
  const smooth = (a: number, b: number, v: number) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, u = ((x + 0.5) / size) * 2 - 1, v = ((y + 0.5) / size) * 2 - 1, r = Math.hypot(u, v);
    const cloudy = layers[0]![i]! * 0.4 + layers[1]![i]! * 0.3 + layers[2]![i]! * 0.2 + layers[3]![i]! * 0.1;
    // Foam is a net of threads around bubbles rather than a cloud.
    const threads = 1 - Math.min(1, Math.abs(layers[1]![i]! * 0.55 + layers[2]![i]! * 0.45 - 0.5) * 5);
    const puff = smooth(1, 0.1, r + (cloudy - 0.5) * 1.1) * smooth(1, 0.8, r);
    // Snow compressed by fur is shallower than the weight-bearing heel and digits.
    const ragged = (cloudy - 0.5) * 0.18;
    const hollow = smooth(1, 0.35, Math.hypot(u / 0.78, (v - 0.06) / 0.84) + ragged);
    const heel = smooth(1, 0.35, Math.hypot(u / 0.48, (v + 0.23) / 0.32) + ragged);
    let print = Math.max(0.30 * hollow, 0.88 * heel);
    for (const [px, py, w, h] of TOES) {
      const toe = smooth(1, 0.35, Math.hypot((u - px) / w, (v - py) / h) + ragged);
      const claw = smooth(1, 0.2, Math.hypot((u - px * 1.07) / 0.045, (v - py - h - 0.06) / 0.065));
      print = Math.max(print, 0.94 * toe, 0.52 * claw);
    }
    data.set([smooth(1, 0.35, r), puff, cloudy * 0.45 + threads * 0.55, print].map((n) => Math.round(Math.min(1, Math.max(0, n)) * 255)), i * 4);
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
