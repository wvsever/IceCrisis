// Fixture-only LOD error: vertical distance to the emitted coarse triangles.
// This is an upper bound on nearest-surface vertex error, not the canonical
// producer's exact Euclidean measurement.
export function triangleHeight(a, b, c, d, u, v) {
  // grid() emits [a,c,b] and [b,c,d], with the diagonal from b to c.
  return u + v <= 1
    ? a * (1 - u - v) + b * u + c * v
    : b * (1 - v) + c * (1 - u) + d * (u + v - 1);
}

export function fixtureTerrainError(fine, fineCells, coarse, coarseCells) {
  const stride = fineCells / coarseCells;
  if (!Number.isInteger(coarseCells) || coarseCells < 1 || !Number.isInteger(stride) || stride < 1 ||
      fine.length !== 3 * (fineCells + 1) ** 2 || coarse.length !== 3 * (coarseCells + 1) ** 2) {
    throw new Error('fixture terrain grids must have matching integer subdivisions');
  }
  const height = (positions, cells, x, z) => positions[(z * (cells + 1) + x) * 3 + 1];
  let error = 0;
  for (let z = 0; z <= fineCells; z++) for (let x = 0; x <= fineCells; x++) {
    const i = Math.min(Math.floor(x / stride), coarseCells - 1);
    const j = Math.min(Math.floor(z / stride), coarseCells - 1);
    const u = x / stride - i, v = z / stride - j;
    const h = (a, b) => height(coarse, coarseCells, a, b);
    const actual = triangleHeight(h(i, j), h(i + 1, j), h(i, j + 1), h(i + 1, j + 1), u, v);
    error = Math.max(error, Math.abs(height(fine, fineCells, x, z) - actual));
  }
  return error;
}
