import type { Point } from './math';

export type FloeModel = 'ice-floe-a' | 'ice-floe-b';

/**
 * Collision sizes of the factory models, in model space (see README, "Scale and collision").
 * `top` is the top of the factory collision box. `outline` is that box with its corners cut to
 * follow the ice: the plain box extends up to 0.9 m over open water at the corners.
 */
export interface FloeShape {
  readonly dimensions: readonly [number, number, number];
  readonly box: { readonly center: readonly [number, number, number]; readonly size: readonly [number, number, number] };
  readonly top: number;
  readonly outline: readonly Point[];
}

const points = (rows: number[][]): Point[] => rows.map(([x, z]) => ({ x: x!, z: z! }));

export const FLOE_SHAPES: Record<FloeModel, FloeShape> = {
  'ice-floe-a': {
    dimensions: [5.646, 1.594, 5.231],
    box: { center: [-0.091, -0.238, 0.017], size: [4.969, 1, 4.603] },
    top: 0.262,
    outline: points([[2.394, 1.118], [1.043, 2.318], [-0.926, 2.318], [-2.576, 1.218],
      [-2.576, -0.834], [-0.576, -2.284], [1.444, -2.284], [2.394, -1.284]]),
  },
  'ice-floe-b': {
    dimensions: [4.751, 1.537, 5.905],
    box: { center: [-0.085, -0.251, -0.097], size: [4.181, 1, 5.196] },
    top: 0.249,
    outline: points([[2.006, 1.051], [0.656, 2.501], [-1.276, 2.501], [-2.176, 0.401],
      [-2.176, -0.595], [-0.526, -2.695], [0.956, -2.695], [2.006, -1.045]]),
  },
};

/** Factory bear capsule, lying along +Z. */
export const BEAR_CAPSULE = { center: [0, 0.4, 0], size: [0.36, 0.6, 1.05] } as const;
export const FISH_LENGTH = 0.445;

export interface EdgeInfo { inset: number; nx: number; nz: number }

/**
 * Distance to the nearest edge line of a convex outline, positive inside, with the inward normal.
 * Outside a corner this underestimates the true distance slightly; every rule uses the same measure.
 */
export function edgeInfo(outline: readonly Point[], x: number, z: number): EdgeInfo {
  let best: EdgeInfo = { inset: Infinity, nx: 0, nz: 0 };
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!, b = outline[(i + 1) % outline.length]!;
    const ex = b.x - a.x, ez = b.z - a.z, length = Math.hypot(ex, ez);
    const nx = -ez / length, nz = ex / length;
    const inset = (x - a.x) * nx + (z - a.z) * nz;
    if (inset < best.inset) best = { inset, nx, nz };
  }
  return best;
}
