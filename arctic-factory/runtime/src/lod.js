// LOD selection: the descriptor's policy decides. Pure functions: a fixed camera always gives the same result.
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

/**
 * Level by an instance's descriptor policy. `distance`: entry i is where lod<i> gives way to lod<i+1>, measured to the
 * instance's bounding box. `fixed`: that level. Without a policy the projected error decides.
 */
export function chooseLevel(policy, levels, view) {
  const error = lod => levels.find(l => l.lod === lod)?.geometricErrorMetres;
  let lod;
  if (policy?.type === 'fixed') lod = policy.level;
  else if (policy?.type === 'distance') {
    const at = policy.switchDistancesMetres;
    if (!at?.length || !at.every((d, i) => d > (at[i - 1] ?? 0))) throw new Error('LOD switch distances must increase');
    if (at.length > levels.length - 1) throw new Error(`LOD policy switches to ${at.length + 1} levels, the part has ${levels.length}`);
    lod = at.filter(d => view.distance >= d).length;
  } else if (policy) throw new Error(`Unknown LOD policy ${policy.type}`);
  else lod = selectLod(levels, view);
  return {
    lod, policy: policy?.type ?? 'projected-error',
    projectedErrorPixels: Math.round(100 * projectedErrorPixels(error(lod) ?? 0, view.distance, view.verticalFovDegrees, view.viewportHeight)) / 100,
  };
}

/** DEV photographic review: retain the descriptor's finest required level and only refine terrain
 * when the actual lens or viewport would exceed the landform reference budget. The game adapter
 * continues to use chooseLevel directly; fixed and policy-free instances are unchanged. */
export const TERRAIN_REVIEW_MAX_ERROR_PIXELS = 2.5;
export function chooseReviewLevel(assetId, policy, levels, view) {
  const descriptor = chooseLevel(policy, levels, view);
  if (assetId !== 'AF-TERRAIN-001' || policy?.type !== 'distance') return descriptor;
  const lod = selectLod(levels.filter(level => level.lod <= descriptor.lod), {
    ...view, pixelThreshold: TERRAIN_REVIEW_MAX_ERROR_PIXELS,
  });
  const error = levels.find(level => level.lod === lod).geometricErrorMetres;
  return { ...descriptor, lod, descriptorLod: descriptor.lod,
    reviewRefined: lod !== descriptor.lod,
    projectedErrorPixels: Math.round(100 * projectedErrorPixels(error, view.distance, view.verticalFovDegrees, view.viewportHeight)) / 100 };
}

/** Instances per level and asset, e.g. { 'AF-TERRAIN-001': { lod0: 12, lod1: 40 } }. */
export function summarizeLods(choices) {
  const summary = {};
  for (const { node, lod } of choices) {
    const asset = summary[node.split('/')[0]] ??= {};
    asset[`lod${lod}`] = (asset[`lod${lod}`] ?? 0) + 1;
  }
  return summary;
}

// Isolated review override only; never change descriptor policies or game selection.
export function parseReviewLod(value) {
  if (value == null) return null;
  const m = /^([A-Za-z0-9][A-Za-z0-9_.:/-]{0,127})=([0-9]|[1-9][0-9])$/.exec(value);
  if (!m) throw Error('review-lod must be INSTANCE=LEVEL');
  return { instance: m[1], level: Number(m[2]) };
}
export function reviewLodChoice(override, instanceId, levels, view, choice) {
  if (!override || override.instance !== instanceId) return choice;
  const level = levels.find(l => l.lod === override.level);
  if (!level) throw Error('Instance '+instanceId+': unavailable review lod'+override.level);
  return {...choice, lod: level.lod, policy: 'review-override',
    projectedErrorPixels: Math.round(100*projectedErrorPixels(level.geometricErrorMetres,view.distance,view.verticalFovDegrees,view.viewportHeight))/100};
}
