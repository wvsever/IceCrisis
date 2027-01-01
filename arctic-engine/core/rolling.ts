/** Soft noise for the shape of land, the same to the last bit in every browser and on the server. */
/** Sines are not the same everywhere, so this uses whole numbers only. */
const grain = (i: number, j: number, s: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) & 65535) / 65535; };
/** 0 to 1, one hill or hollow for each whole step of x and z. Another `s` gives other land. */
export function rolling(x: number, z: number, s: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10);
  return (grain(i, j, s) * (1 - a) + grain(i + 1, j, s) * a) * (1 - b) + (grain(i, j + 1, s) * (1 - a) + grain(i + 1, j + 1, s) * a) * b;
}
/** From 0 at `a` to 1 at `b`, without a corner at either end. `a` may be the larger one. */
export const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
