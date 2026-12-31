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
  const h = new Float32Array(count), dx = new Float32Array(count), dy = new Float32Array(count), waves: number[][] = [];
  for (let w = 0; w < WAVES; w++) {
    // As much slope in long waves as in short ones, a little less at both ends. Short waves run in more directions.
    const part = (w + random()) / WAVES, k = LONGEST * (SHORTEST / LONGEST) ** part, wild = random() + random() + random() - 1.5, angle = wild * (0.75 + part * 0.9);
    const kx = Math.round(k * Math.cos(angle)), ky = Math.round(k * Math.sin(angle)), long = Math.hypot(kx, ky); if (long < 2) continue;
    const slope = Math.min(1, 0.55 + part * 3) * Math.min(1, 0.3 + (1 - part) * 3) * (0.6 + random() * 0.8);
    waves.push([kx, ky, slope / long, random() * Math.PI * 2, kx / long, ky / long]);
  }
  // Row by row with a Fourier transform. Two real rows fit in one complex one: the heights, with the push along x; then the push along y.
  const turn = fourier(size), re = new Float64Array(size), im = new Float64Array(size), re2 = new Float64Array(size), im2 = new Float64Array(size);
  for (let y = 0; y < size; y++) {
    re.fill(0); im.fill(0); re2.fill(0); im2.fill(0);
    for (const [kx, ky, high, phase, ux, uy] of waves as [number, number, number, number, number, number][]) {
      const a = (ky * y / size) * Math.PI * 2 + phase, c = Math.cos(a) * high / 2, d = Math.sin(a) * high / 2, p = kx & mask, q = -kx & mask;
      re[p]! += c - c * ux; im[p]! += d - d * ux; re[q]! += c + c * ux; im[q]! += -d - d * ux;
      re2[p]! -= d * uy; im2[p]! += c * uy; re2[q]! -= d * uy; im2[q]! -= c * uy;
    }
    turn(re, im); turn(re2, im2);
    for (let x = 0, n = y * size; x < size; x++, n++) { h[n] = re[x]!; dx[n] = im[x]!; dy[n] = re2[x]!; }
  }
  const spread = (f: Float32Array) => { let sum = 0; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) sum += (f[y * size + ((x + 1) & mask)]! - f[y * size + ((x - 1) & mask)]!) ** 2 + (f[((y + 1) & mask) * size + x]! - f[((y - 1) & mask) * size + x]!) ** 2; return Math.sqrt(sum / count) / 2; };
  // Water moves towards the crests: they become narrow and the troughs wide.
  const push = CUSP / spread(h), sharp = new Float32Array(count);
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    let a = x - dx[n]! * push, b = y - dy[n]! * push;
    for (let t = 0; ; t++) {
      const i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = i & mask, l = (i + 1) & mask, c = (j & mask) * size, d = ((j + 1) & mask) * size, p = (1 - u) * (1 - v), q = u * (1 - v), r = (1 - u) * v, s = u * v;
      if (t) { sharp[n] = h[c + k]! * p + h[c + l]! * q + h[d + k]! * r + h[d + l]! * s; break; }
      a = x - (dx[c + k]! * p + dx[c + l]! * q + dx[d + k]! * r + dx[d + l]! * s) * push; b = y - (dy[c + k]! * p + dy[c + l]! * q + dy[d + k]! * r + dy[d + l]! * s) * push;
    }
  }
  const even = 1 / (spread(sharp) * 2 * STEEPEST), froth = frothPicture(size), out = new Uint8Array(count * 4), byte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v + 0.5);
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    const sx = (sharp[y * size + ((x + 1) & mask)]! - sharp[y * size + ((x - 1) & mask)]!) * even, sy = (sharp[((y + 1) & mask) * size + x]! - sharp[((y - 1) & mask) * size + x]!) * even;
    out[n * 4] = byte(128 + sx * 127); out[n * 4 + 1] = byte(128 + sy * 127); out[n * 4 + 2] = froth[n]!; out[n * 4 + 3] = byte((sx * sx + sy * sy) * 255);
  }
  return out;
}

/** From waves to a row of points, in place. `size` is a power of two. */
function fourier(size: number) {
  const c = new Float64Array(size / 2), s = new Float64Array(size / 2), back = new Uint16Array(size), bits = Math.log2(size);
  for (let n = 0; n < size / 2; n++) { c[n] = Math.cos((n / size) * Math.PI * 2); s[n] = Math.sin((n / size) * Math.PI * 2); }
  for (let n = 0; n < size; n++) for (let b = 0; b < bits; b++) if (n & (1 << b)) back[n]! |= 1 << (bits - 1 - b);
  return (re: Float64Array, im: Float64Array) => {
    for (let n = 0; n < size; n++) { const m = back[n]!; if (m > n) { const a = re[n]!, b = im[n]!; re[n] = re[m]!; im[n] = im[m]!; re[m] = a; im[m] = b; } }
    for (let half = 1; half < size; half *= 2) for (let k = 0, step = size / half / 2; k < half; k++) {
      const wr = c[k * step]!, wi = s[k * step]!;
      for (let a = k; a < size; a += half * 2) { const b = a + half, x = re[b]! * wr - im[b]! * wi, y = re[b]! * wi + im[b]! * wr; re[b] = re[a]! - x; im[b] = im[a]! - y; re[a]! += x; im[a]! += y; }
    }
  };
}

/** Froth: films of bubbles of very different sizes, torn open, thick in some places and thin in others. */
function frothPicture(size: number): Uint8Array {
  const hash = (x: number, y: number, s: number) => { let v = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); v = Math.imul(v ^ (v >>> 13), 1103515245); return ((v ^ (v >>> 16)) >>> 0) / 4294967296; };
  const cloud = (cells: number, s: number) => {
    const all = new Float32Array(cells * cells); for (let n = 0; n < all.length; n++) all[n] = hash(n % cells, Math.floor(n / cells), s);
    return (u: number, v: number) => {
      const x = (u + 1) * cells, y = (v + 1) * cells, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b), l = i % cells, r = (i + 1) % cells, t = (j % cells) * cells, d = ((j + 1) % cells) * cells;
      return (all[t + l]! * (1 - f) + all[t + r]! * f) * (1 - g) + (all[d + l]! * (1 - f) + all[d + r]! * f) * g;
    };
  };
  const bend1 = cloud(6, 1), bend2 = cloud(23, 2), lean1 = cloud(6, 3), lean2 = cloud(23, 4), thick1 = cloud(5, 5), thick2 = cloud(11, 6), thick3 = cloud(29, 7), kind = cloud(9, 8);
  /** 1 on the film between two bubbles, 0 inside them. */
  const film = (cells: number, s: number) => {
    const wide = cells + 6, spots = new Float32Array(wide * wide * 2);
    // Three more cells on each side, so nothing has to be wrapped below.
    for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) { const n = ((j - 3 + cells) % cells) * cells + ((i - 3 + cells) % cells), k = (j * wide + i) * 2; spots[k] = i - 3 + hash(n, 0, s); spots[k + 1] = j - 3 + hash(n, 1, s); }
    return (u: number, v: number) => {
      const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y); let near = 9, next = 9;
      for (let q = j + 2; q <= j + 4; q++) for (let n = (q * wide + i + 2) * 2, end = n + 6; n < end; n += 2) {
        const a = spots[n]! - x, b = spots[n + 1]! - y, d = a * a + b * b;
        if (d < near) { next = near; near = d; } else if (d < next) next = d;
      }
      return Math.max(0, 1 - (Math.sqrt(next) - Math.sqrt(near)) * 2.2);
    };
  };
  const large = film(13, 10), small = film(31, 20), tiny = film(71, 30), raw = new Float32Array(size * size), BINS = 4096, share = new Float32Array(BINS), bin = (v: number) => Math.min(BINS - 1, Math.floor((v / 2.4) * BINS));
  // All but the smallest bubbles are large enough to be worked out for every other point only.
  const half = size / 2, base = new Float32Array(half * half), lace = new Float32Array(half * half), where = new Float32Array(half * half);
  for (let y = 0, n = 0; y < half; y++) for (let x = 0; x < half; x++, n++) {
    const u = x / half, v = y / half, a = u + (bend1(u, v) - 0.5) * 0.09 + (bend2(u, v) - 0.5) * 0.03, b = v + (lean1(u, v) - 0.5) * 0.09 + (lean2(u, v) - 0.5) * 0.03, which = where[n] = kind(u, v);
    base[n] = (thick1(a, b) * 0.45 + thick2(a, b) * 0.33 + thick3(a, b) * 0.22) * 1.5; lace[n] = Math.max(large(a, b) * (1 - which), small(a, b) * 0.9 * (0.35 + which * 0.65));
  }
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    const i = x >> 1, j = (y >> 1) * half, k = (i + (x & 1)) % half, l = (((y >> 1) + (y & 1)) % half) * half, a = j + i, b = j + k, c = l + i, d = l + k, specks = tiny(x / size, y / size) * 0.65;
    raw[n] = (base[a]! + base[b]! + base[c]! + base[d]!) / 4 + Math.max((lace[a]! + lace[b]! + lace[c]! + lace[d]!) / 4, specks * where[a]!) * 0.62 + specks * 0.12; share[bin(raw[n]!)]! += 256 / raw.length;
  }
  // Every value takes the place that it has among all others.
  for (let n = 1; n < BINS; n++) share[n]! += share[n - 1]!;
  const out = new Uint8Array(raw.length); for (let n = 0; n < out.length; n++) out[n] = Math.min(255, share[bin(raw[n]!)]!);
  return out;
}

export function waveTexture(): DataTexture {
  const t = new DataTexture(wavePicture(), SIZE, SIZE, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
