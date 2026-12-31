/** One seamless picture of gravel, made in code once: for bare earth and for the shingle of a beach. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, type Texture } from 'three';

/** Chance from 0 to 1 that is the same for the same whole numbers. */
export const chance = (a: number, b: number, c = 0) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c + 1, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** A seamless picture of gravel from above: RG how it slopes, B light and dark from stone to stone, A how far a place stands out, 0 in the earth between the stones. */
function gravelPicture(size = 256): Texture {
  const high = new Float32Array(size * size), tone = new Float32Array(size * size).fill(0.3); let k = 0; const some = () => chance(k++, 5, 91);
  const stone = (big: number) => {
    // Flat stones with blunt corners, from large to small, so small ones lie between large ones.
    const x = some() * size, y = some() * size, a = some() * 3.14, c = Math.cos(a), s = Math.sin(a), long = big * (1 + some() * 0.5), wide = big * (0.65 + some() * 0.3), pale = 0.12 + some() ** 1.5 * 0.88, lean = (some() - 0.5) * 0.5, tall = Math.sqrt(big / 17), far = Math.ceil(long), b = some() * 6.28, e = b + 1.6 + some() * 2;
    const bx = Math.cos(b) / 0.72, by = Math.sin(b) / 0.72, ex = Math.cos(e) / 0.8, ey = Math.sin(e) / 0.8;
    for (let j = -far; j <= far; j++) for (let i = -far; i <= far; i++) {
      const u = (i * c + j * s) / long, v = (j * c - i * s) / wide, round = u * u * u * u + v * v * v * v + u * u * v * v * 1.6, one = u * bx + v * by, two = u * ex + v * ey; if (round >= 1 || one >= 1 || two >= 1) continue;
      // Two sides have broken off straight.
      const d = Math.max(round, one > 0 ? one ** 5 : 0, two > 0 ? two ** 5 : 0);
      const n = ((Math.floor(y) + j + size) % size) * size + ((Math.floor(x) + i + size) % size), h = tall * (0.8 * Math.sqrt(1 - d) + 0.1 + lean * u * 0.6); if (h > high[n]!) { high[n] = h; tone[n] = pale; }
    }
  };
  for (let n = 0; n < 26; n++) stone(10 + 9 * some()); for (let n = 0; n < 190; n++) stone(4 + 4 * some()); for (let n = 0; n < 1500; n++) stone(1.5 + 1.8 * some());
  const data = new Uint8Array(size * size * 4), at = (x: number, y: number) => high[((y + size) % size) * size + ((x + size) % size)]!, byte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const row = (y: number) => { for (let x = 0, n = y * size; x < size; x++, n++) { data[n * 4] = byte(128 + (at(x + 1, y) - at(x - 1, y)) * 190); data[n * 4 + 1] = byte(128 + (at(x, y + 1) - at(x, y - 1)) * 190); data[n * 4 + 2] = tone[n]! * 255; data[n * 4 + 3] = byte(high[n]! * 255); } };
  for (let y = 0; y < size; y++) row(y);
  const t = new DataTexture(data, size, size, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
let pebbles: Texture | null = null;
export const gravel = () => pebbles ??= gravelPicture();
