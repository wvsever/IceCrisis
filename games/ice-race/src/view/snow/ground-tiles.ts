/** Which pieces of the land have a place in the picture of the tracks, and where. Only the trail and its banks need one, so that picture can be fine. */

/** Metres along the side of one piece. */
export const TILE = 6;
/** Points around each piece that repeat those of its neighbours, so a soft read near its edge needs no other piece. */
export const GUTTER = 2;

export interface Tiles {
  /** Pieces of the whole land. */ readonly cols: number; readonly rows: number;
  /** The place of each piece in the picture, counted row by row, or -1. */ readonly slots: Int16Array; readonly count: number;
  /** Places in one row of the picture. */ readonly across: number;
  /** Points along the side of one piece, without the gutter. */ readonly points: number;
  /** Size of the picture. */ readonly width: number; readonly height: number;
}

/** Gives every piece that is needed a place, with as many points as fit (at most `finest` along a side). */
export function layTiles(cols: number, rows: number, needed: (i: number, j: number) => boolean, widest = 8192, tallest = 4096, finest = 150): Tiles {
  const slots = new Int16Array(cols * rows).fill(-1); let count = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (needed(i, j)) slots[j * cols + i] = count++;
  let points = finest; const across = () => Math.floor(widest / (points + 2 * GUTTER));
  while (points > 8 && Math.ceil(count / across()) * (points + 2 * GUTTER) > tallest) points--;
  const size = points + 2 * GUTTER, wide = Math.max(1, Math.min(across(), count));
  return { cols, rows, slots, count, across: wide, points, width: wide * size, height: Math.max(1, Math.ceil(count / wide)) * size };
}
/** The point of the picture where piece (i, j) begins, after its gutter, or null. */
export function placeOf(t: Tiles, i: number, j: number): readonly [number, number] | null {
  if (i < 0 || j < 0 || i >= t.cols || j >= t.rows) return null;
  const slot = t.slots[j * t.cols + i]!, size = t.points + 2 * GUTTER; return slot < 0 ? null : [(slot % t.across) * size + GUTTER, Math.floor(slot / t.across) * size + GUTTER];
}
/** Calls `each` for all pieces that a box touches, gutters included, with the part of the box that lies in each. All in metres from the corner of the land. */
export function touched(t: Tiles, x0: number, z0: number, x1: number, z1: number, each: (i: number, j: number, x0: number, z0: number, x1: number, z1: number, place: readonly [number, number]) => void) {
  const rim = (GUTTER / t.points) * TILE;
  for (let j = Math.floor((z0 - rim) / TILE); j * TILE - rim < z1; j++) for (let i = Math.floor((x0 - rim) / TILE); i * TILE - rim < x1; i++) {
    const place = placeOf(t, i, j); if (!place) continue;
    const a = Math.max(x0, i * TILE - rim), b = Math.max(z0, j * TILE - rim), c = Math.min(x1, (i + 1) * TILE + rim), d = Math.min(z1, (j + 1) * TILE + rim); if (a < c && b < d) each(i, j, a, b, c, d, place);
  }
}
