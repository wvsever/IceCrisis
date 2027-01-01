/**
 * How far every point of a grid is from the nearest marked one, in points: 0 on a marked one. Each row and each column is gone through twice, and the
 * nearest marked point is handed on from neighbour to neighbour; the result is at most a small part of a point too far.
 */
export function distances(wide: number, high: number, marked: (i: number, j: number) => boolean): Float32Array {
  const dx = new Int16Array(wide * high).fill(9999), dz = new Int16Array(wide * high).fill(9999), out = new Float32Array(wide * high);
  for (let j = 0, n = 0; j < high; j++) for (let i = 0; i < wide; i++, n++) if (marked(i, j)) dx[n] = dz[n] = 0;
  const near = (n: number, i: number, j: number, a: number, b: number) => {
    if (i + a < 0 || i + a >= wide || j + b < 0 || j + b >= high) return; const m = n + b * wide + a, x = dx[m]! + a, z = dz[m]! + b;
    if (dx[m] !== 9999 && x * x + z * z < dx[n]! * dx[n]! + dz[n]! * dz[n]!) { dx[n] = x; dz[n] = z; }
  };
  for (let j = 0; j < high; j++) {
    for (let i = 0; i < wide; i++) { const n = j * wide + i; near(n, i, j, -1, 0); near(n, i, j, 0, -1); near(n, i, j, -1, -1); near(n, i, j, 1, -1); }
    for (let i = wide - 1; i >= 0; i--) near(j * wide + i, i, j, 1, 0);
  }
  for (let j = high - 1; j >= 0; j--) {
    for (let i = wide - 1; i >= 0; i--) { const n = j * wide + i; near(n, i, j, 1, 0); near(n, i, j, 0, 1); near(n, i, j, 1, 1); near(n, i, j, -1, 1); }
    for (let i = 0; i < wide; i++) near(j * wide + i, i, j, -1, 0);
  }
  for (let n = 0; n < out.length; n++) out[n] = Math.hypot(dx[n]!, dz[n]!);
  return out;
}
