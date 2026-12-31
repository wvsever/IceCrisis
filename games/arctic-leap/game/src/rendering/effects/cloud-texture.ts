import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { createRandom } from '../../simulation/math';
import { noise } from './texture';

/** Four different puffs in one texture. Red and green: the slope of the puff to the right and up. Blue: how dense it is. Alpha: a net of water threads. */
export function cloudTexture(size = 256): DataTexture {
  const random = createRandom(211), half = size / 2, data = new Uint8Array(size * size * 4);
  const layers = [6, 12, 24, 48].map((cells) => noise(size, cells, random));
  const smooth = (v: number) => { const u = Math.min(1, Math.max(0, v)); return u * u * (3 - 2 * u); };
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, r = Math.hypot((((x % half) + 0.5) / half) * 2 - 1, (((y % half) + 0.5) / half) * 2 - 1);
    // Folded noise gives round billows with sharp folds between them.
    const billow = layers.reduce((sum, layer, n) => sum + Math.abs(layer[i]! * 2 - 1) * [0.5, 0.27, 0.15, 0.08][n]!, 0);
    height[i] = smooth((1 - r) * 1.5 - billow * 0.6 + 0.06) * smooth((1 - r) * 8);
  }
  const at = (x: number, y: number) => height[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))]!;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, steep = size / 26;
    const dx = (at(x - 1, y) - at(x + 1, y)) * steep, dy = (at(x, y - 1) - at(x, y + 1)) * steep, long = Math.hypot(dx, dy, 1);
    const r = Math.hypot((((x % half) + 0.5) / half) * 2 - 1, (((y % half) + 0.5) / half) * 2 - 1);
    const threads = 1 - Math.min(1, Math.abs(layers[1]![i]! * 0.55 + layers[2]![i]! * 0.45 - 0.5) * 4.5);
    const web = (threads * 0.75 + layers[3]![i]! * 0.25) * smooth((1 - r) * 2.2);
    data.set([dx / long * 0.5 + 0.5, dy / long * 0.5 + 0.5, height[i]!, web].map((n) => Math.round(Math.min(1, Math.max(0, n)) * 255)), i * 4);
  }
  const texture = new DataTexture(data, size, size);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
