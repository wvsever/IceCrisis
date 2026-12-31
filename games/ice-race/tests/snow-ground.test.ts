import { describe, expect, it } from 'vitest';
import { GUTTER, layTiles, placeOf, TILE, touched } from '../src/view/snow/ground-tiles.ts';

const ring = (i: number, j: number) => Math.abs(Math.hypot(i - 30, j - 24) - 15) < 3;

describe('the picture of the tracks', () => {
  it('gives every piece of the trail a place of its own inside the picture', () => {
    const t = layTiles(63, 50, ring), size = t.points + 2 * GUTTER, seen = new Set<string>();
    for (let j = 0; j < 50; j++) for (let i = 0; i < 63; i++) {
      const p = placeOf(t, i, j); if (!ring(i, j)) { expect(p).toBeNull(); continue; }
      expect(p![0] - GUTTER + size).toBeLessThanOrEqual(t.width); expect(p![1] - GUTTER + size).toBeLessThanOrEqual(t.height); seen.add(p!.join());
    }
    expect(seen.size).toBe(t.count); expect(placeOf(t, -1, 3)).toBeNull(); expect(placeOf(t, 63, 3)).toBeNull();
  });
  it('gets coarser rather than larger than the graphics card allows', () => {
    const t = layTiles(80, 80, () => true); expect(t.count).toBe(6400); expect(t.points).toBeLessThan(150); expect(t.width).toBeLessThanOrEqual(8192); expect(t.height).toBeLessThanOrEqual(4096);
  });
  it('draws a track into every piece it touches, also into the points around the neighbours, and nowhere twice', () => {
    const t = layTiles(8, 8, () => true), found: string[] = [], rim = (GUTTER / t.points) * TILE; let area = 0;
    touched(t, TILE - 0.5, 1, TILE + 0.5, 2, (i, j, x0, z0, x1, z1) => { found.push(`${i},${j}`); area += (x1 - x0) * (z1 - z0); });
    expect(found).toEqual(['0,0', '1,0']); expect(area).toBeCloseTo(1 + 2 * rim, 5);
    // Beside the border, but still within the gutter of the next piece.
    found.length = 0; touched(t, TILE - 0.5, 1, TILE - rim / 2, 2, (i, j) => found.push(`${i},${j}`)); expect(found).toEqual(['0,0', '1,0']);
    found.length = 0; touched(t, -9, -9, -3, -3, (i, j) => found.push(`${i},${j}`)); expect(found).toEqual([]);
  });
});
