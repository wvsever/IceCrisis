import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, type Texture } from 'three';

/** Seamless shapes of ice. RG: which way the surface leans. B: height. A: cracks. */
export interface Reliefs { /** Broken faces, as where a glacier calves. */ broken: Texture; /** Shallow cups that air and meltwater carve into the walls of an ice cave. */ cups: Texture }
let made: Reliefs | undefined;

const SIZE = 512;
/** Fixed chance, so the ice is the same each time. */
export function chance(seed: number): () => number { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/** Two layers of cells; `shape` gives the height from the place inside the nearest cell. */
function cells(across: number, up: number, seed: number, shape: (dx: number, dy: number, near: number, tilt: readonly [number, number, number]) => number, high: Float32Array, crack: Float32Array | null, power: number) {
  const random = chance(seed), n = across * up, px = new Float32Array(n), py = new Float32Array(n), tilt = Array.from({ length: n }, () => [random() - 0.5, random() - 0.5, random()] as const);
  for (let c = 0; c < n; c++) { px[c] = random(); py[c] = random(); }
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    // Slightly bent, so no edge is a ruler line.
    const a = (x / SIZE) * Math.PI * 2, b = (y / SIZE) * Math.PI * 2, u = (x / SIZE) * across + Math.sin(b * 3 + Math.sin(a * 2)) * 0.09 + Math.sin(b * 11 + a * 4) * 0.025, v = (y / SIZE) * up + Math.sin(a * 3 + Math.sin(b * 2) * 1.3) * 0.09 + Math.sin(a * 13 - b * 5) * 0.025;
    const iu = Math.floor(u), iv = Math.floor(v); let near = 9, next = 9, at = 0, ax = 0, ay = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = (((iu + i) % across) + across) % across + across * ((((iv + j) % up) + up) % up), dx = u - iu - i - px[c]!, dy = v - iv - j - py[c]!, d = dx * dx + dy * dy;
      if (d < near) { next = near; near = d; at = c; ax = dx; ay = dy; } else if (d < next) next = d;
    }
    const k = y * SIZE + x; high[k]! += shape(ax, ay, near, tilt[at]!) * power;
    if (crack) crack[k] = Math.max(crack[k]!, 1 - Math.min(1, (Math.sqrt(next) - Math.sqrt(near)) * 26));
  }
}

function texture(high: Float32Array, crack: Float32Array, steep: number): Texture {
  const out = new Uint8Array(SIZE * SIZE * 4), at = (x: number, y: number) => high[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]!;
  let low = Infinity, top = -Infinity; for (const h of high) { low = Math.min(low, h); top = Math.max(top, h); }
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const n = (y * SIZE + x) * 4, lean = (a: number) => 128 - Math.max(-1, Math.min(1, a * steep)) * 127;
    out[n] = lean(at(x + 1, y) * 2 + at(x + 1, y + 1) + at(x + 1, y - 1) - at(x - 1, y) * 2 - at(x - 1, y + 1) - at(x - 1, y - 1));
    out[n + 1] = lean(at(x, y + 1) * 2 + at(x + 1, y + 1) + at(x - 1, y + 1) - at(x, y - 1) * 2 - at(x + 1, y - 1) - at(x - 1, y - 1));
    out[n + 2] = ((high[y * SIZE + x]! - low) / (top - low)) * 255; out[n + 3] = crack[y * SIZE + x]! * 255;
  }
  const t = new DataTexture(out, SIZE, SIZE, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function reliefs(): Reliefs {
  if (made) return made;
  const n = SIZE * SIZE, a = new Float32Array(n), ac = new Float32Array(n), b = new Float32Array(n), bc = new Float32Array(n);
  const flat = (dx: number, dy: number, _: number, t: readonly [number, number, number]) => t[2] * 0.55 + dx * t[0] * 1.3 + dy * t[1] * 1.3;
  cells(7, 4, 11, flat, a, ac, 1); cells(17, 11, 23, flat, a, null, 0.36); cells(41, 37, 5, flat, a, null, 0.1);
  const cup = (_dx: number, _dy: number, near: number) => near;
  cells(8, 6, 31, cup, b, null, 1); cells(17, 15, 47, cup, b, null, 0.28);
  // Few long cracks in the smooth ice.
  cells(3, 3, 91, () => 0, b, bc, 0);
  return made = { broken: texture(a, ac, 3.2), cups: texture(b, bc, 9) };
}
