// LOD selection by projected geometric error. Pure functions: a fixed camera always gives the same result.
const LOD_NODE = /^(AF-[A-Z]+-[0-9]{3})\/(.+)\/lod([0-9]+)$/;

export function parseLodNode(name) {
  const m = LOD_NODE.exec(name ?? '');
  return m && { assetId: m[1], part: m[2], lod: Number(m[3]) };
}

/** Projected size in pixels of a world-space error at a distance. */
export function projectedErrorPixels(errorMetres, distance, verticalFovDegrees, viewportHeight) {
  return errorMetres * viewportHeight / (2 * Math.tan(verticalFovDegrees * Math.PI / 360) * Math.max(distance, 1e-3));
}

/** Nearest distance from a point to an axis-aligned box given as [min, max] triples. */
export function distanceToBox(p, min, max) {
  let d = 0;
  for (let i = 0; i < 3; i++) d += Math.max(min[i] - p[i], 0, p[i] - max[i]) ** 2;
  return Math.sqrt(d);
}

/**
 * Coarsest level whose error stays within the pixel threshold; LOD0 if none does.
 * levels: [{ lod, geometricErrorMetres }]
 */
export function selectLod(levels, { distance, verticalFovDegrees, viewportHeight, pixelThreshold = 1 }) {
  const sorted = [...levels].sort((a, b) => a.lod - b.lod);
  let chosen = sorted[0];
  for (const level of sorted) {
    if (!Number.isFinite(level.geometricErrorMetres) || level.geometricErrorMetres < 0) throw new Error(`LOD ${level.lod} has no measured geometric error`);
    if (projectedErrorPixels(level.geometricErrorMetres, distance, verticalFovDegrees, viewportHeight) <= pixelThreshold) chosen = level;
  }
  return chosen.lod;
}
