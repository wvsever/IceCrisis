// Small deterministic tileable textures made on the CPU: macro noise and water slopes. No downloads.
import { Data3DTexture, DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three/webgpu';

function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function texture(data, size) {
  const t = new DataTexture(data, size, size, RGBAFormat, data instanceof Uint16Array ? HalfFloatType : UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.colorSpace = NoColorSpace; t.anisotropy = 1; t.needsUpdate = true;
  return t;
}

/** Four independent tileable fractal value noises, each normalised to 0..1. Half float: clouds magnify it a lot. */
export function createNoiseTexture(size = 256, seed = 7) {
  const data = new Uint16Array(size * size * 4);
  for (let c = 0; c < 4; c++) {
    const field = new Float32Array(size * size);
    for (let o = 0, cells = 4, amp = 1; o < 6; o++, cells *= 2, amp *= 0.55) {
      const rnd = random(seed * 131 + c * 17 + o), lattice = Float32Array.from({ length: cells * cells }, rnd);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v);
        const f = (u - i) ** 2 * (3 - 2 * (u - i)), g = (v - j) ** 2 * (3 - 2 * (v - j));
        const at = (a, b) => lattice[(b % cells) * cells + a % cells];
        field[y * size + x] += amp * ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g);
      }
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of field) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    field.forEach((v, i) => { data[i * 4 + c] = DataUtils.toHalfFloat((v - lo) / (hi - lo)); });
  }
  return texture(data, size);
}

/**
 * Gradient noise in space, three independent fields in RGB, 0.5 + half the value. Repeats after `cells` units, one unit to a cell.
 * A single reading stands in for some 600 operations of the same noise worked out on the graphics card.
 */
export function createSolidTexture({ cells = 16, texels = 4, seed = 5 } = {}) {
  const size = cells * texels, data = new Uint8Array(size ** 3 * 4).fill(255), fade = t => t * t * t * (t * (t * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t;
  const DIRECTIONS = [[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]];
  for (let c = 0; c < 3; c++) {
    const rnd = random(seed * 131 + c), lean = Array.from({ length: cells ** 3 }, () => DIRECTIONS[Math.floor(rnd() * 12)]);
    for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const at = [x, y, z].map(v => (v + 0.5) / texels), i = at.map(Math.floor), [fx, fy, fz] = at.map((v, k) => v - i[k]);
      const corner = (a, b, d) => { const g = lean[(((i[2] + d) % cells) * cells + (i[1] + b) % cells) * cells + (i[0] + a) % cells]; return g[0] * (fx - a) + g[1] * (fy - b) + g[2] * (fz - d); };
      const u = fade(fx), v = fade(fy), row = (b, d) => mix(corner(0, b, d), corner(1, b, d), u);
      data[((z * size + y) * size + x) * 4 + c] = Math.round(127.5 + 127.5 * mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), fade(fz)));
    }
  }
  const t = new Data3DTexture(data, size, size, size);
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.magFilter = t.minFilter = LinearFilter; // three makes no mipmaps of solids, so fade it out by the size of a pixel
  t.colorSpace = NoColorSpace; t.needsUpdate = true;
  return t;
}

/** Tileable wave field: RG = slope (0.5 is flat), B = height. A sum of periodic sines with a wind-aligned spectrum. */
export function createWaveTexture(size = 256, seed = 3) {
  const rnd = random(seed), waves = [];
  while (waves.length < 56) {
    const k = 2 + Math.floor(22 * rnd() ** 1.6), a = rnd() * 2 * Math.PI;
    const kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a)), n = Math.hypot(kx, ky);
    if (n < 2) continue;
    // Capillary-gravity chop: mostly along +y, with enough cross waves to avoid visible stripes.
    waves.push({ kx, ky, amp: (0.35 + 0.65 * Math.abs(ky / n)) / n ** 1.35, phase: rnd() * 2 * Math.PI });
  }
  const sx = new Float32Array(size * size), sy = new Float32Array(size * size), h = new Float32Array(size * size);
  let max = 0, top = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    for (const w of waves) {
      const p = 2 * Math.PI * (w.kx * x + w.ky * y) / size + w.phase, c = w.amp * Math.cos(p);
      sx[i] += w.kx * c; sy[i] += w.ky * c; h[i] += w.amp * Math.sin(p);
    }
    max = Math.max(max, Math.abs(sx[i]), Math.abs(sy[i])); top = Math.max(top, Math.abs(h[i]));
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = 127.5 + 127.5 * sx[i] / max; data[i * 4 + 1] = 127.5 + 127.5 * sy[i] / max;
    data[i * 4 + 2] = 127.5 + 127.5 * h[i] / top; data[i * 4 + 3] = 255;
  }
  return texture(data, size);
}

/**
 * Tileable broken solids seen from outside: angular stones or shallow conchoidal flakes.
 * RG = lean of the normal / 4 + 0.5 (tangents of up to 2), B = 0 in the joints to 1 on the faces, A = one random value per piece.
 * A negative `dish` hollows each piece, `edge` is the slope of its rim and `rim` the width of that rim in cells.
 */
export function createCellTexture({ size = 512, cells = 20, seed = 11, tilt = 0.8, dish = 0, edge = 1.2, rim = 0.22, stretch = 1 } = {}) {
  const rnd = random(seed), rows = Math.max(1, Math.round(cells / stretch)), n = cells * rows;
  const field = () => Float32Array.from({ length: n }, rnd);
  const [px, py, weight, tx, ty, tone] = [field(), field(), field(), field(), field(), field()];
  const data = new Uint8Array(size * size * 4), pack = v => Math.max(0, Math.min(255, Math.round((v / 4 + 0.5) * 255)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * cells, v = y / size * rows, i = Math.floor(u), j = Math.floor(v);
    let a = Infinity, b = Infinity, k = 0, ax = 0, ay = 0, bx = 0, by = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const c = ((j + dj + rows) % rows) * cells + (i + di + cells) % cells;
      const dx = u - i - di - px[c], dy = v - j - dj - py[c], d = dx * dx + dy * dy - 0.55 * weight[c]; // weights vary the size
      if (d < a) { b = a; bx = ax; by = ay; a = d; ax = dx; ay = dy; k = c; } else if (d < b) { b = d; bx = dx; by = dy; }
    }
    // The bisector of two weighted centres is a straight joint; its distance and direction shape the rim.
    const nx = ax - bx, ny = ay - by, span = Math.hypot(nx, ny) + 1e-6, gap = (b - a) / (2 * span);
    const t = Math.min(1, gap / rim), fall = (1 - t) * edge, o = (y * size + x) * 4;
    data[o] = pack((tx[k] - 0.5) * 2 * tilt + dish * ax + fall * nx / span);
    data[o + 1] = pack((ty[k] - 0.5) * 2 * tilt + dish * ay + fall * ny / span);
    data[o + 2] = 255 * t * (2 - t); data[o + 3] = 255 * tone[k];
  }
  return texture(data, size);
}
