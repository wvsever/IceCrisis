/** One seamless picture of wind waves for the water, made once in code. Water reads it at several scales, each turned and drifting its own way. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';

/** The slopes in the picture have a mean square of 1; the picture holds them up to this many times that. */
export const STEEPEST = 2.8;
const SIZE = 512, WAVES = 130, LONGEST = 3, SHORTEST = 72, CUSP = 0.2;

/**
 * R and G: slope along x and along y. A: the square of the slope. The small levels of the picture average the slopes away, but not
 * their square: what is missing there is how rough the water is within one pixel. B: froth, spread evenly, so that a share of
 * the picture lies above 1 minus that share.
 * Waves run along +x, more or less. Each fits a whole number of times in the picture, and so the picture has no seams.
 */
export function wavePicture(size = SIZE): Uint8Array {
  let seed = 7919; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, mask = size - 1, count = size * size;
  const h = new Float32Array(count), dx = new Float32Array(count), dy = new Float32Array(count), rises = new Float32Array(size), pushes = new Float32Array(size);
  for (let w = 0; w < WAVES; w++) {
    // As much slope in long waves as in short ones, a little less at both ends. Short waves run in more directions.
    const part = (w + random()) / WAVES, k = LONGEST * (SHORTEST / LONGEST) ** part, wild = random() + random() + random() - 1.5, angle = wild * (0.75 + part * 0.9);
    const kx = Math.round(k * Math.cos(angle)), ky = Math.round(k * Math.sin(angle)), long = Math.hypot(kx, ky); if (long < 2) continue;
    const slope = Math.min(1, 0.55 + part * 3) * Math.min(1, 0.3 + (1 - part) * 3) * (0.6 + random() * 0.8), high = slope / long, phase = random() * Math.PI * 2, ux = kx / long, uy = ky / long;
    for (let n = 0; n < size; n++) { const a = (n / size) * Math.PI * 2 + phase; rises[n] = Math.cos(a) * high; pushes[n] = -Math.sin(a) * high; }
    for (let y = 0, n = 0; y < size; y++) for (let x = 0, at = (ky * y) & mask; x < size; x++, n++, at = (at + kx) & mask) { h[n]! += rises[at]!; const push = pushes[at]!; dx[n]! += push * ux; dy[n]! += push * uy; }
  }
  const read = (f: Float32Array, x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = i & mask, b = (i + 1) & mask, c = (j & mask) * size, d = ((j + 1) & mask) * size;
    return (f[c + a]! * (1 - u) + f[c + b]! * u) * (1 - v) + (f[d + a]! * (1 - u) + f[d + b]! * u) * v;
  };
  const spread = (f: Float32Array) => { let sum = 0; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) sum += (f[y * size + ((x + 1) & mask)]! - f[y * size + ((x - 1) & mask)]!) ** 2 + (f[((y + 1) & mask) * size + x]! - f[((y - 1) & mask) * size + x]!) ** 2; return Math.sqrt(sum / count) / 2; };
  // Water moves towards the crests: they become narrow and the troughs wide.
  const push = CUSP / spread(h), sharp = new Float32Array(count);
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    let a = x, b = y; for (let t = 0; t < 3; t++) { const p = x - read(dx, a, b) * push, q = y - read(dy, a, b) * push; a = (a + p) / 2; b = (b + q) / 2; }
    sharp[n] = read(h, a, b);
  }
  const even = 1 / (spread(sharp) * 2 * STEEPEST), froth = frothPicture(size), out = new Uint8Array(count * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    const sx = (sharp[y * size + ((x + 1) & mask)]! - sharp[y * size + ((x - 1) & mask)]!) * even, sy = (sharp[((y + 1) & mask) * size + x]! - sharp[((y - 1) & mask) * size + x]!) * even;
    out[n * 4] = byte(128 + sx * 127); out[n * 4 + 1] = byte(128 + sy * 127); out[n * 4 + 2] = froth[n]!; out[n * 4 + 3] = byte((sx * sx + sy * sy) * 255);
  }
  return out;
}

/** Froth: films of bubbles of very different sizes, torn open, thick in some places and thin in others. */
function frothPicture(size: number): Uint8Array {
  const hash = (x: number, y: number, s: number) => { let v = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); v = Math.imul(v ^ (v >>> 13), 1103515245); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  const soft = (u: number, v: number, cells: number, s: number) => {
    const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b), at = (p: number, q: number) => hash(((p % cells) + cells) % cells, ((q % cells) + cells) % cells, s);
    return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
  };
  /** 1 on the film between two bubbles, 0 inside them. */
  const film = (cells: number, s: number) => {
    const spots = new Float32Array(cells * cells * 2); for (let n = 0; n < cells * cells; n++) { spots[n * 2] = hash(n, 0, s); spots[n * 2 + 1] = hash(n, 1, s); }
    return (u: number, v: number) => {
      const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y); let near = 9, next = 9;
      for (let q = j - 1; q <= j + 1; q++) for (let p = i - 1; p <= i + 1; p++) {
        const n = ((((q % cells) + cells) % cells) * cells + (((p % cells) + cells) % cells)) * 2, a = p + spots[n]! - x, b = q + spots[n + 1]! - y, d = a * a + b * b;
        if (d < near) { next = near; near = d; } else if (d < next) next = d;
      }
      return Math.max(0, 1 - (Math.sqrt(next) - Math.sqrt(near)) * 2.2);
    };
  };
  const large = film(13, 10), small = film(31, 20), tiny = film(71, 30), raw = new Float32Array(size * size), BINS = 4096, share = new Float32Array(BINS), bin = (v: number) => Math.min(BINS - 1, Math.floor((v / 2.4) * BINS));
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    const u = x / size, v = y / size, bend = (soft(u, v, 6, 1) - 0.5) * 0.09 + (soft(u, v, 23, 2) - 0.5) * 0.03, lean = (soft(u, v, 6, 3) - 0.5) * 0.09 + (soft(u, v, 23, 4) - 0.5) * 0.03, a = u + bend, b = v + lean;
    const thick = soft(a, b, 5, 5) * 0.45 + soft(a, b, 11, 6) * 0.33 + soft(a, b, 29, 7) * 0.22, which = soft(u, v, 9, 8);
    const specks = tiny(u, v) * 0.65;
    raw[n] = thick * 1.5 + Math.max(large(a, b) * (1 - which), small(a, b) * 0.9 * (0.35 + which * 0.65), specks * which) * 0.62 + specks * 0.12; share[bin(raw[n]!)]! += 256 / raw.length;
  }
  // Every value takes the place that it has among all others.
  for (let n = 1; n < BINS; n++) share[n]! += share[n - 1]!;
  return Uint8Array.from(raw, (v) => Math.min(255, share[bin(v)]!));
}

export function waveTexture(): DataTexture {
  const t = new DataTexture(wavePicture(), SIZE, SIZE, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
