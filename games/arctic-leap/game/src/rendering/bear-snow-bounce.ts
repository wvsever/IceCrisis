import { toLocal, type Floe, type FloePose } from '../simulation/course';
import { clamp, type Vec3 } from '../simulation/math';
import { edgeInfo, FLOE_SHAPES, type FloeModel } from '../simulation/shapes';
import type { BearMode } from '../simulation/simulation';

/** Presentation-only estimate of reflected snow. No mutation of the course,
 * collision geometry, player state, material inputs or RNG. */
const MODE_BOUNCE: Readonly<Record<BearMode, number>> = { ice: 1, climb: 0.7, air: 0.5, swim: 0.1 };
const BASE_COVERAGE = 0.5, QUALIFIED_REVIEW_LIMIT = 0.75;
const RINGS = 4, AZIMUTHS = 12;
const RAYS = Array.from({ length: RINGS * AZIMUTHS }, (_, i) => {
  // Midpoints in sin²(theta) integrate projected solid angle on a downward
  // horizontal reference surface; alternating azimuths reduce axial bias.
  const ring = Math.floor(i / AZIMUTHS), u = (ring + 0.5) / RINGS;
  const angle = 2 * Math.PI * ((i % AZIMUTHS + (ring % 2) * 0.5) / AZIMUTHS);
  const slope = Math.sqrt(u / (1 - u));
  return { x: Math.cos(angle) * slope, z: Math.sin(angle) * slope, slope };
});
const MAX_SLOPE = Math.sqrt((RINGS - 0.5) / 0.5);
const RADII = Object.fromEntries(Object.entries(FLOE_SHAPES).map(([id, shape]) =>
  [id, Math.max(...shape.outline.map(p => Math.hypot(p.x, p.z)))])) as Record<FloeModel, number>;
const MAX_SOFT_EDGE = 0.35;

/** Approximate the fraction of a projected lower hemisphere covered by the
 * moving course floes. The flat collision outlines proxy snow-bearing ice:
 * they are not measured snow albedo, visibility, cast shadows, or the exact
 * view factor at every fur fragment. Water and non-course scenery contribute
 * no snow in this estimate. Soft edges and temporal smoothing reduce sampling
 * transitions; union coverage prevents overlapping floes double counting. */
export function estimateBearSnowCoverage(origin: Readonly<Vec3>, floes: readonly Floe[], poses: readonly FloePose[]): number {
  if (floes.length !== poses.length) throw Error('Snow coverage requires matching floe poses');
  if (![origin.x, origin.y, origin.z].every(Number.isFinite)) return 0;
  const nearby: { model: FloeModel; pose: FloePose; x: number; z: number; height: number }[] = [];
  for (let i = 0; i < floes.length; i++) {
    const { model } = floes[i]!, pose = poses[i]!, shape = FLOE_SHAPES[model];
    const height = origin.y - shape.top;
    // A downward ray cannot reach a horizontal plane above its origin.
    if (!(height > 0) || !Number.isFinite(height)) continue;
    const dx = origin.x - pose.x, dz = origin.z - pose.z;
    const limit = RADII[model] + height * MAX_SLOPE + MAX_SOFT_EDGE;
    if (dx * dx + dz * dz > limit * limit) continue;
    const local = toLocal(pose, origin.x, origin.z);
    nearby.push({ model, pose, ...local, height });
  }
  if (!nearby.length) return 0;
  let coverage = 0;
  for (const ray of RAYS) {
    let hit = 0;
    for (const { model, pose, x, z, height } of nearby) {
      const px = x + height * (ray.x * pose.cos - ray.z * pose.sin);
      const pz = z + height * (ray.x * pose.sin + ray.z * pose.cos);
      const soft = Math.min(MAX_SOFT_EDGE, 0.08 + 0.1 * height * ray.slope);
      const inset = edgeInfo(FLOE_SHAPES[model].outline, px, pz).inset;
      const t = clamp((inset + soft) / (2 * soft), 0, 1);
      hit = Math.max(hit, t * t * (3 - 2 * t));
      if (hit === 1) break;
    }
    coverage += hit;
  }
  return clamp(coverage / RAYS.length, 0, 1);
}

/** Preserve existing mode attenuation. The 75% cap is the PB-10D reviewed
 * artistic candidate, not measured physical coverage. Missing coverage
 * denotes the unchanged authored night policy. */
export function bearSnowBounceTarget(mode: BearMode, coverage?: number): number {
  return MODE_BOUNCE[mode] * (coverage === undefined ? 1 :
    clamp(Number.isFinite(coverage) ? coverage : 0, 0, QUALIFIED_REVIEW_LIMIT) / BASE_COVERAGE);
}

/** Daytime uses frame-rate-independent exponential response and initializes
 * directly at the first pose. Night retains its original initial value and
 * linear per-frame transition. No simulation time or state is changed. */
export function smoothBearSnowBounce(previous: number | undefined, target: number, seconds: number, night: boolean): number {
  const dt = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const from = previous ?? (night ? 1 : target);
  const weight = night ? Math.min(1, dt * 5) : -Math.expm1(-dt * 5);
  return from + (target - from) * weight;
}

/** Debug-only receipt of inputs actually bound for a presented frame. Null
 * coverage denotes the existing night policy. Never an authoritative state. */
export interface BearLightingFrame {
  tick: number;
  mode: BearMode;
  profile: string;
  time: number;
  seconds: number;
  origin: Vec3;
  coverage: number | null;
  previous: number | null;
  target: number;
  smoothed: number;
  nightMultiplier: number | null;
  applied: { strength: number; ground: number[] };
}
