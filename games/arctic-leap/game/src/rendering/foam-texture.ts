import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import { createRandom } from '../simulation/math';

/** Distance to the nearest and second nearest of `count` x `count` scattered points, one in every field of a repeating grid, in fields. */
function cells(count: number, random: () => number) {
  const at = Array.from({ length: count * count }, () => [random(), random()] as const), wrap = (n: number) => ((n % count) + count) % count;
  return (u: number, v: number) => {
    const x = u * count, y = v * count, fx = Math.floor(x), fy = Math.floor(y);
    let first = 9, second = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const [px, py] = at[wrap(fy + j) * count + wrap(fx + i)]!, d = Math.hypot(fx + i + px - x, fy + j + py - y);
      if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    return [first, second] as const;
  };
}

/**
 * Repeating picture of foam. Red is a net: 1 in the threads between the holes, 0 in the middle of a hole. Foam that gets thinner
 * keeps only the highest values, so its holes grow until loose threads are left. Green is the grain of small bubbles.
 */
export function foamTexture(size = 256): DataTexture {
  const random = createRandom(97), data = new Uint8Array(size * size * 4), wide = cells(6, random), middle = cells(13, random), small = cells(29, random), bubbles = cells(58, random);
  const wave = (a: number) => Math.sin(2 * Math.PI * a), thread = ([a, b]: readonly [number, number], width: number) => Math.max(0, 1 - (b - a) / width);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    // Bent a little, or the holes would have straight sides.
    const s = u + 0.013 * wave(3 * v + 0.2) + 0.007 * wave(7 * v + 2 * u), t = v + 0.013 * wave(3 * u + 0.6) + 0.007 * wave(6 * u - 3 * v);
    // The narrower holes sit in the threads of the wider ones, and a slow swell of the whole keeps some regions closed longer.
    const net = 0.50 * thread(wide(s, t), 0.62) + 0.33 * thread(middle(s, t), 0.66) + 0.17 * thread(small(s, t), 0.7) + 0.07 * wave(u + 2 * v) + 0.07 * wave(2 * u - v + 0.3);
    const grain = Math.min(1, bubbles(s, t)[0] / 0.62);
    data.set([net, grain, 0, 1].map((n) => Math.round(255 * Math.min(1, Math.max(0, n)))), (y * size + x) * 4);
  }
  // The same share of every value, so that the thickness of the foam says how much of the water it covers.
  const counts = new Array<number>(256).fill(0);
  for (let i = 0; i < data.length; i += 4) counts[data[i]!]!++;
  let below = 0;
  const rank = counts.map((n) => { below += n; return Math.round((255 * (below - n / 2)) / (size * size)); });
  for (let i = 0; i < data.length; i += 4) data[i] = rank[data[i]!]!;
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
