// Coverage remaps the existing normalized cloud density, not weather simulation.
export const CLOUD_EDGE_WIDTH = 0.18;

/** A bounded smoothstep interval: zero cover hides every sample; full cover shows every sample. */
export function cloudCoverageEdges(cover) {
  if (!Number.isFinite(cover) || cover < 0 || cover > 1) throw new RangeError('Cloud cover must be in [0, 1]');
  const lower = 1 - cover * (1 + CLOUD_EDGE_WIDTH);
  return [lower, lower + CLOUD_EDGE_WIDTH];
}
