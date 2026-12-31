import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, type Texture } from 'three';

function seamless(data: Uint8Array<ArrayBuffer>, size: number): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** A seamless picture of noise: R soft clouds, G cracks, B grain. Everything icy is coloured and roughened from it. */
export function noiseTexture(size = 256): Texture {
  const hash = (x: number, y: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const value = (x: number, y: number, period: number, s: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const at = (a: number, b: number) => hash(((a % period) + period) % period, ((b % period) + period) % period, s);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  const cells = 7, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    let cloud = 0, weight = 0;
    for (let o = 0, p = 4, a = 1; o < 5; o++, p *= 2, a *= 0.55) { cloud += a * value(u * p, v * p, p, o); weight += a; }
    const wu = u * cells + (value(u * 8, v * 8, 8, 9) - 0.5) * 0.7, wv = v * cells + (value(u * 8, v * 8, 8, 11) - 0.5) * 0.7;
    let near = 9, next = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(wu) + i, cy = Math.floor(wv) + j, mx = ((cx % cells) + cells) % cells, my = ((cy % cells) + cells) % cells;
      const d = Math.hypot(cx + hash(mx, my, 21) - wu, cy + hash(mx, my, 22) - wv);
      if (d < near) { next = near; near = d; } else if (d < next) next = d;
    }
    const n = (y * size + x) * 4;
    data[n] = (cloud / weight) * 255;
    data[n + 1] = Math.max(0, 1 - (next - near) * 9) * 255;
    data[n + 2] = hash(x, y, 5) * 255;
    data[n + 3] = 255;
  }
  return seamless(data, size);
}

/** How the noise slopes: RG for a rolling surface with fine cracks. Reading slopes keeps the relief smooth from close by. A picture of its own: the noise stays as it is. */
export function slopeTexture(noise: Texture): Texture {
  const { data, width: size } = noise.image as { data: Uint8Array; width: number }, out = new Uint8Array(size * size * 4);
  const height = (x: number, y: number) => { const n = (((y + size) % size) * size + ((x + size) % size)) * 4; return data[n]! / 255 + (data[n + 1]! / 255) * 0.05; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = (y * size + x) * 4, k = size / 16;
    out[n] = 128 + Math.max(-1, Math.min(1, (height(x + 1, y) - height(x - 1, y)) * k)) * 127;
    out[n + 1] = 128 + Math.max(-1, Math.min(1, (height(x, y + 1) - height(x, y - 1)) * k)) * 127;
    out[n + 3] = 255;
  }
  return seamless(out, size);
}
const slopes = new WeakMap<Texture, Texture>();
/** The slopes of a noise picture, made once. */
export const slopeOf = (noise: Texture) => { let t = slopes.get(noise); if (!t) slopes.set(noise, t = slopeTexture(noise)); return t; };

/** The one that all landscapes share. Nobody changes it, so it does not matter which file is loaded first. */
export const NOISE: Texture = noiseTexture();
