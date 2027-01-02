/** Measured land as a grid of heights, and how it is read. */
export interface Grid { /** The corner, metres between two points, and their number along x and z. */ readonly x: number; readonly z: number; readonly step: number; readonly width: number; readonly height: number; /** Metres, row by row. */ readonly at: Float32Array }

/** Smoothly through four points, from the second to the third. */
const through = (a: number, b: number, c: number, d: number, u: number) => b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
/** Without edges at the points. */
export function smoothly({ x: X, z: Z, step, width: W, height: H, at }: Grid, x: number, z: number): number {
  const u = (x - X) / step, v = (z - Z) / step, i = Math.floor(u), j = Math.floor(v), get = (a: number, b: number) => at[Math.max(0, Math.min(H - 1, b)) * W + Math.max(0, Math.min(W - 1, a))]!;
  const row = (b: number) => through(get(i - 1, b), get(i, b), get(i + 1, b), get(i + 2, b), u - i); return through(row(j - 1), row(j), row(j + 1), row(j + 2), v - j);
}
/** Straight from point to point. Outside, the border goes on. */
export function straight({ x: X, z: Z, step, width: W, height: H, at }: Grid, x: number, z: number): number {
  const u = Math.max(0, Math.min(W - 1.001, (x - X) / step)), v = Math.max(0, Math.min(H - 1.001, (z - Z) / step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, n = j * W + i;
  return (at[n]! * (1 - a) + at[n + 1]! * a) * (1 - b) + (at[n + W]! * (1 - a) + at[n + W + 1]! * a) * b;
}
