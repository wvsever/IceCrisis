/** One seamless picture of slopes, soft clouds and cracks, made in code once. Ice, snow, far land and the shadows of clouds all read it. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';

/** A seamless picture: RG how the surface slopes, B soft clouds, A a few long cracks. The small pictures of it are true averages, so nothing glitters far away. */
function picture(size = 512) {
  let seed = 977; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const turn = Array.from({ length: 1024 }, () => { const a = random() * 6.2832; return [Math.cos(a), Math.sin(a)] as const; });
  /** Gradient noise that repeats after `period`, about -0.7 to 0.7. */
  const noise = (x: number, y: number, period: number, s: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10);
    const at = (di: number, dj: number) => { const g = turn[(((i + di) % period) * 71 + ((j + dj) % period) * 223 + s * 131) % 1024]!; return g[0] * (u - di) + g[1] * (v - dj); };
    return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  };
  const cloud = new Float32Array(size * size), high = new Float32Array(size * size), crack = new Float32Array(size * size);
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    const u = x / size, v = y / size; let c = 0, h = 0;
    for (let o = 0, p = 4, a = 1; o < 6; o++, p *= 2, a *= 0.56) { const k = noise(u * p, v * p, p, o); c += k * a; if (o < 5) h += k * a * 0.82 ** o; }
    cloud[n] = 0.5 + c * 0.52; high[n] = h;
  }
  // Cracks run straight on, turn in small steps, get thinner and sometimes split.
  const draw = (x: number, y: number, way: number, long: number, wide: number, splits: number) => {
    for (let k = 0, bend = 0; k < long; k++) {
      if (k % 9 === 0) bend = (random() - 0.5) * 0.5;
      const a = way + bend; x += Math.cos(a); y += Math.sin(a); const w = wide * (1 - k / long) + 0.45;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const px = Math.floor(x) + i, py = Math.floor(y) + j, n = (((py % size) + size) % size) * size + (((px % size) + size) % size); crack[n] = Math.max(crack[n]!, Math.min(1, Math.max(0, w + 0.7 - Math.hypot(px - x, py - y))) * Math.min(1, 1.6 * (1 - k / long))); }
      if (splits > 0 && random() < 1.6 / long) draw(x, y, way + (random() < 0.5 ? 0.5 : -0.5), long * 0.4, wide * 0.6, 0);
    }
  };
  for (let n = 0; n < 11; n++) draw(random() * size, random() * size, random() * 6.28, 90 + random() * 230, 0.35 + random() * 0.8, 1);
  const data = new Uint8Array(size * size * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0, n = 0; y < size; y++) for (let x = 0; x < size; x++, n++) {
    const at = (i: number, j: number) => high[((y + j + size) % size) * size + ((x + i + size) % size)]!, k = size / 26;
    data.set([byte(0.5 + (at(1, 0) - at(-1, 0)) * k * 0.5), byte(0.5 + (at(0, 1) - at(0, -1)) * k * 0.5), byte(cloud[n]!), byte(crack[n]!)], n * 4);
  }
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
let shared: DataTexture | null = null;
/** The picture, also for others: smooth, so it shows no pattern of its own on large things. */
export const clouds = () => shared ??= picture();
