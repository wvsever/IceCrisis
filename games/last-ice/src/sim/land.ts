/** Heights of open ground on a grid, in centimetres, row after row from north to south. */
export interface Heights { x: number; z: number; cell: number; wide: number; deep: number; cm: readonly number[] }

/** Ground that is not made of boxes. It slopes evenly between the points of its grid. */
export class Land {
  constructor(readonly heights: Heights) {}
  /** Height in metres; far below everything outside the grid. */
  at(x: number, z: number): number {
    const { heights: h } = this, u = (x - h.x) / h.cell, v = (z - h.z) / h.cell, i = Math.floor(u), j = Math.floor(v);
    if (!(i >= 0 && j >= 0 && i < h.wide - 1 && j < h.deep - 1)) return -Infinity;
    const a = u - i, b = v - j, n = i + j * h.wide, y = (k: number) => h.cm[k]! / 100;
    return (y(n) * (1 - a) + y(n + 1) * a) * (1 - b) + (y(n + h.wide) * (1 - a) + y(n + h.wide + 1) * a) * b;
  }
}
/** How far a look along `dir` goes before it meets the land, at most `far`. */
export function overLand(land: Land | undefined, from: readonly [number, number, number], dir: readonly [number, number, number], far: number, pad = 0): number {
  if (land) for (let t = 0.3; t <= far; t += 0.3) if (land.at(from[0] + dir[0] * t, from[2] + dir[2] * t) > from[1] + dir[1] * t - pad) return Math.max(0, t - 0.3);
  return far;
}
