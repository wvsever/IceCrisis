import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureTerrainError, triangleHeight } from './fixture-terrain-error.mjs';

function grid(cells, height) {
  const result = [];
  for (let z = 0; z <= cells; z++) for (let x = 0; x <= cells; x++) {
    result.push(x / cells, height(x / cells, z / cells), z / cells);
  }
  return Float32Array.from(result);
}

test('uses both triangles and the shared b-c diagonal, not a bilinear patch', () => {
  assert.equal(triangleHeight(0, 10, 10, 0, 0.25, 0.25), 5);
  assert.equal(triangleHeight(0, 10, 10, 0, 0.75, 0.75), 5);
  assert.equal(triangleHeight(0, 10, 10, 0, 0.5, 0.5), 10);
});

test('bilinear saddle hides five metres of actual vertical deviation', () => {
  const saddle = (x, z) => 10 * (x + z - 2 * x * z);
  assert.equal(fixtureTerrainError(grid(2, saddle), 2, grid(1, saddle), 1), 5);
});

test('affine surface remains exact across all grid cells including outer edges', () => {
  const plane = (x, z) => 16 * x - 8 * z + 4;
  assert.equal(fixtureTerrainError(grid(8, plane), 8, grid(2, plane), 2), 0);
});

test('reads emitted coarse vertices and includes boundary deviations', () => {
  const fine = grid(4, () => 0), coarse = grid(2, () => 0);
  coarse[coarse.length - 2] = 3;
  assert.equal(fixtureTerrainError(fine, 4, coarse, 2), 3);
});

test('rejects mismatched grid subdivisions', () => {
  assert.throws(() => fixtureTerrainError(grid(3, () => 0), 3, grid(2, () => 0), 2), /matching integer subdivisions/);
});
