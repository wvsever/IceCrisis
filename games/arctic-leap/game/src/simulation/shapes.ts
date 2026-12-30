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

/** Distance from the centre to the ice at the waterline, in 32 directions from +X towards +Z, measured on the exported factory model. For drawing only. */
export const ICE_EDGE: Record<FloeModel, number[]> = {
  'ice-floe-a': [2.6, 2.63, 2.64, 2.41, 2.42, 2.4, 2.42, 2.45, 2.32, 2.4, 2.38, 2.39, 2.43, 2.56, 2.75, 2.72, 2.64, 2.6, 2.52, 2.59, 2.57, 2.4, 2.28, 2.33, 2.39, 2.51, 2.44, 2.59, 2.74, 2.65, 2.64, 2.67],
  'ice-floe-b': [2.1, 2.07, 2.13, 2.2, 2.4, 2.55, 2.41, 2.47, 2.61, 2.68, 2.89, 2.47, 2.27, 2.13, 2.02, 2.14, 2.2, 2.15, 2.13, 2.15, 2.4, 2.47, 2.54, 2.62, 2.81, 2.72, 2.63, 2.38, 2.18, 2.2, 2.16, 2.18],
};

/** Factory bear capsule, lying along +Z. */
export const BEAR_CAPSULE = { center: [0, 0.4, 0], size: [0.36, 0.6, 1.05] } as const;
export const FISH_LENGTH = 0.445;

/** Start and inward normal of every edge, four numbers each. Outlines never change, so each is measured once. */
const measured = new WeakMap<readonly Point[], Float64Array>();
function edgesOf(outline: readonly Point[]): Float64Array {
  let edges = measured.get(outline);
  if (!edges) {
    edges = new Float64Array(outline.length * 4);
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i]!, b = outline[(i + 1) % outline.length]!;
      const ex = b.x - a.x, ez = b.z - a.z, length = Math.hypot(ex, ez);
      edges.set([a.x, a.z, -ez / length, ex / length], i * 4);
    }
    measured.set(outline, edges);
  }
  return edges;
}

export interface EdgeInfo { inset: number; nx: number; nz: number }

/**
 * Distance to the nearest edge line of a convex outline, positive inside, with the inward normal.
 * Outside a corner this underestimates the true distance slightly; every rule uses the same measure.
 */
export function edgeInfo(outline: readonly Point[], x: number, z: number): EdgeInfo {
  const edges = edgesOf(outline);
  let inset = Infinity, nx = 0, nz = 0, normalInset = Infinity;
  // At a vertex, the two incident edge distances are mathematically equal.
  // Local/world round trips can perturb them by a few ULPs in Node versus
  // Chromium. Keep the first numerically tied normal, but always retain the
  // exact minimum inset for the collision and clearance rules.
  const normalTieMetres = 1e-10;
  for (let i = 0; i < edges.length; i += 4) {
    const ax = edges[i]!, az = edges[i + 1]!, ex = edges[i + 2]!, ez = edges[i + 3]!;
    const d = (x - ax) * ex + (z - az) * ez;
    if (d < normalInset - normalTieMetres) { normalInset = d; nx = ex; nz = ez; }
    if (d < inset) inset = d;
  }
  return { inset, nx, nz };
}
