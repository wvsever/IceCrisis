/** Measured land as a grid of heights, and how it is read. */
import { distances } from '../../../../arctic-engine/core/distance.ts';
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';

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
/** Height of the mesh of the mountains: of the two triangles between four points of the survey. */
export function onMesh({ x: X, z: Z, step, width: W, height: H, at }: Grid, x: number, z: number): number {
  const u = Math.max(0, Math.min(W - 1.001, (x - X) / step)), v = Math.max(0, Math.min(H - 1.001, (z - Z) / step)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, n = j * W + i;
  return a + b <= 1 ? at[n]! + (at[n + 1]! - at[n]!) * a + (at[n + W]! - at[n]!) * b : at[n + W + 1]! + (at[n + W]! - at[n + W + 1]!) * (1 - a) + (at[n + 1]! - at[n + W + 1]!) * (1 - b);
}
/** The same for land with much sea: a row holds pieces of land, each with the column where it begins, its first height and the steps to the next points. All else is sea, 0. */
export function piecesOf({ x, z, step, unit, width, height, rows }: { readonly x: number; readonly z: number; readonly step: number; readonly unit: number; readonly width: number; readonly height: number; readonly rows: readonly (readonly (readonly number[])[])[] }): Grid {
  const at = new Float32Array(width * height); rows.forEach((row, j) => { for (const [from, first, ...steps] of row) { let n = j * width + from!, y = first!; at[n] = y * unit; for (const v of steps) at[++n] = (y += v) * unit; if (n >= (j + 1) * width) throw new RangeError(`Row ${j} of the survey is too long`); } }); return { x, z, step, width, height, at };
}
/** A grid as the files of the Arctic Factory have it: the steps from one point of a row to the next, in units of so many metres. */
export interface Steps { readonly x: number; readonly z: number; readonly step: number; readonly unit: number; readonly width: number; readonly height: number; readonly rows: readonly (readonly number[] | string)[] }
/** A row that is written as text: one letter for each number from -43 to 43, `~` and two letters for one beyond that, `}` and a letter for so many zeros. */
export function unpacked(row: string): number[] {
  const letter = (at: number) => { const c = row.charCodeAt(at); return c === 123 ? 57 : c - 35; }, out: number[] = [];
  for (let k = 0; k < row.length; k++) { const c = row[k]; if (c === '}') { for (let n = letter(++k); n > 0; n--) out.push(0); } else if (c === '~') { out.push(letter(k + 1) * 87 + letter(k + 2) - 3784); k += 2; } else out.push(letter(k) - 43); } return out;
}
/** `planes`: the numbers are how much those steps change from one row to the next. */
export const gridOf = ({ x, z, step, unit, width, height, rows }: Steps, planes = false): Grid => { const at = new Float32Array(width * height), before = new Array<number>(width).fill(0); rows.forEach((written, j) => { const row = typeof written === 'string' ? unpacked(written) : written; if (row.length !== width) throw new RangeError(`Row ${j} of the survey has another length`); let y = 0; row.forEach((v, i) => { const more = planes ? (before[i]! += v) : v; at[j * width + i] = (y += more) * unit; }); }); return { x, z, step, width, height, at }; };
/** The same with the ground under open water, which the survey has as 0: nobody measured it here, and it goes down by `falls` for each metre from the shore, at most to `deep`. */
export function sunk(g: Grid, deep: number, falls: number): Grid { const far = distances(g.width, g.height, (i, j) => g.at[j * g.width + i]! > 0); return { ...g, at: g.at.map((y, n) => (y > 0 ? y : -Math.min(deep, far[n]! * g.step * falls))) }; }
/** A grid whose border lies on a coarser one around it, over so many metres, so there is no gap between the two. */
export function joined(g: Grid, around: Grid, over: number): Grid { const { width: W, height: H, step } = g; return { ...g, at: g.at.map((y, n) => { const i = n % W, j = (n - i) / W, rim = Math.min(i, j, W - 1 - i, H - 1 - j) * step; if (rim >= over) return y; const own = smooth(0, over, rim); return y * own + straight(around, g.x + i * step, g.z + j * step) * (1 - own); }) }; }
/** The land of a stage among its mountains. */
export function wallOf(near: Grid, mountains: Grid) {
  const LAND = { x: near.x, z: near.z, w: (near.width - 1) * near.step, h: (near.height - 1) * near.step } as const;
  const steep: Grid = { ...near, at: near.at.map((_, n) => { const W = near.width, H = near.height, i = n % W, j = (n - i) / W, get = (a: number, b: number) => near.at[Math.max(0, Math.min(H - 1, b)) * W + Math.max(0, Math.min(W - 1, a))]!; return Math.hypot(get(i + 1, j) - get(i - 1, j), get(i, j + 1) - get(i, j - 1)) / (2 * near.step); }) };
  /** How much the land rises for each metre, at the points of the survey. */ const steepAt = (x: number, z: number) => straight(steep, x, z);
  /** Height of the land. What is finer than the survey is invented: steep rock is broken into ribs and ledges. At the border it lies on the mountains around. */
  const heightOf = (x: number, z: number): number => {
    const rim = Math.min(x - LAND.x, LAND.x + LAND.w - x, z - LAND.z, LAND.z + LAND.h - z), own = smooth(1, 45, rim); if (own <= 0) return straight(mountains, x, z);
    const s = smooth(0.55, 1.3, steepAt(x, z)), rock = s > 0 ? s * ((rolling(x * 0.16, z * 0.16, 91) - 0.5) * 4 + (rolling(x * 0.41, z * 0.41, 92) - 0.5) * 1.7) : 0, high = smoothly(near, x, z) + rock * own;
    return own < 1 ? high * own + straight(mountains, x, z) * (1 - own) : high;
  };
  return { LAND, steepAt, heightOf };
}
