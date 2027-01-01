/**
 * Ground that stays where it is: one grid of heights, which the rules and the drawing both read, so that what drives on it always stands on what is seen.
 * Whoever makes the land gives its height at a point of the grid. That is asked once for each point, in squares, when somebody first comes near.
 */
/** A piece of land, in metres: its corner and its size. */
export interface Area { readonly x: number; readonly z: number; readonly w: number; readonly h: number }
export interface Slope { /** Height. */ y: number; /** How much it rises per metre along x and z. */ dx: number; dz: number }
export interface Ground {
  readonly area: Area; /** Metres between the points of the grid. */ readonly cell: number;
  /** All heights, row by row from the corner of the area. Asking for them makes those that nobody needed yet. The ground is a smooth surface near these points, see `at`. */
  readonly grid: { readonly data: Float32Array; readonly width: number; readonly height: number };
  /** The ground under a place. The surface has no edges, so nothing bumps over the grid. */ at(x: number, z: number): Slope;
  height(x: number, z: number): number;
}
/** Points along the side of a square that is made in one go. */
const SQUARE = 64;

export function groundOf(area: Area, cell: number, made: (x: number, z: number) => number): Ground {
  const width = Math.floor(area.w / cell) + 1, height = Math.floor(area.h / cell) + 1, cols = Math.ceil(width / SQUARE), rows = Math.ceil(height / SQUARE);
  if (!(width >= 3 && height >= 3)) throw new RangeError(`No room for a grid: ${area.w} by ${area.h} metres`);
  let data: Float32Array | null = null, left = cols * rows; const had = new Uint8Array(left);
  const points = () => (data ??= new Float32Array(width * height));
  const make = (c: number, r: number) => {
    const to = points(); had[r * cols + c] = 1; left--;
    for (let j = r * SQUARE; j < Math.min(height, (r + 1) * SQUARE); j++) for (let i = c * SQUARE; i < Math.min(width, (c + 1) * SQUARE); i++) to[j * width + i] = made(area.x + i * cell, area.z + j * cell);
  };
  const all = () => { if (left) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!had[r * cols + c]) make(c, r); return points(); };
  function at(x: number, z: number): Slope {
    const u = (x - area.x) / cell, v = (z - area.z) / cell, i = Math.max(1, Math.min(width - 2, Math.round(u))), j = Math.max(1, Math.min(height - 2, Math.round(v))), a = Math.max(-0.5, Math.min(0.5, u - i)), b = Math.max(-0.5, Math.min(0.5, v - j));
    if (left) for (let r = Math.floor((j - 1) / SQUARE); r * SQUARE <= j + 1; r++) for (let c = Math.floor((i - 1) / SQUARE); c * SQUARE <= i + 1; c++) if (!had[r * cols + c]) make(c, r);
    // A quadratic B-spline: nine points, and a slope without steps.
    const d = points(), p0 = 0.5 * (0.5 - a) ** 2, p1 = 0.75 - a * a, p2 = 0.5 * (0.5 + a) ** 2, q0 = 0.5 * (0.5 - b) ** 2, q1 = 0.75 - b * b, q2 = 0.5 * (0.5 + b) ** 2, n = j * width + i, W = width;
    const r0 = d[n - W - 1]! * p0 + d[n - W]! * p1 + d[n - W + 1]! * p2, r1 = d[n - 1]! * p0 + d[n]! * p1 + d[n + 1]! * p2, r2 = d[n + W - 1]! * p0 + d[n + W]! * p1 + d[n + W + 1]! * p2;
    const d0 = a - 0.5, d1 = -2 * a, d2 = a + 0.5, s0 = d[n - W - 1]! * d0 + d[n - W]! * d1 + d[n - W + 1]! * d2, s1 = d[n - 1]! * d0 + d[n]! * d1 + d[n + 1]! * d2, s2 = d[n + W - 1]! * d0 + d[n + W]! * d1 + d[n + W + 1]! * d2;
    return { y: r0 * q0 + r1 * q1 + r2 * q2, dx: (s0 * q0 + s1 * q1 + s2 * q2) / cell, dz: (r0 * (b - 0.5) - r1 * 2 * b + r2 * (b + 0.5)) / cell };
  }
  return { area, cell, get grid() { return { data: all(), width, height }; }, at, height: (x, z) => at(x, z).y };
}
