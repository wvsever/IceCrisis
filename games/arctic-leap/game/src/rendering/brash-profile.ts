import { Frustum, type Matrix4, type Sphere } from 'three';
import type { IcePiece } from '../world/decoration';
import { brashBounds, brashGeometry, iceVariant } from './brash-ice';
import { partitionIce, type IceVisibility } from './brash-spatial';

export interface BrashView {
  label: string;
  projection: Matrix4;
  coordinateSystem?: Parameters<Frustum['setFromProjectionMatrix']>[1];
}

export interface BrashCandidate {
  /** null denotes the existing single batch per silhouette family. */
  cellSize: number | null;
  residentBatches: number;
  residentInstances: number;
  views: { label: string; visible: IceVisibility }[];
  total: IceVisibility;
  peakDraws: number;
  peakTriangles: number;
}

export interface BrashBudget {
  /** Explicit limits: no guessed exchange rate between calls and triangles. */
  maxVisibleDraws: number;
  maxResidentBatches: number;
}

interface BoundedBatch {
  bound: Sphere;
  instances: number;
  triangles: number;
}

const empty = (): IceVisibility => ({ batches: 0, instances: 0, triangles: 0 });

/**
 * Deterministic, renderer-independent comparison of conservative submission
 * candidates. This does not execute shaders or measure GPU time. One bound per
 * batch covers the entire animated envelope, so camera samples need no time
 * stepping or mutable instance allocations. Input is already quality-thinned.
 */
export function profileBrash(pieces: readonly IcePiece[], views: readonly BrashView[], sizes: readonly number[]): BrashCandidate[] {
  if (!views.length) throw new RangeError('At least one camera view is required');
  if (new Set(views.map(v => v.label)).size !== views.length) throw new RangeError('Camera labels must be unique');
  if (sizes.some(s => !Number.isFinite(s) || s <= 0)) throw new RangeError('Invalid brash cell size');
  const families = new Map<number, IcePiece[]>();
  for (const piece of pieces) {
    const variant = iceVariant(piece);
    const family = families.get(variant);
    if (family) family.push(piece);
    else families.set(variant, [piece]);
  }
  const geometries = new Map([...families.keys()].map(variant => [variant, brashGeometry(variant)]));
  const frusta = views.map(v => new Frustum().setFromProjectionMatrix(v.projection, v.coordinateSystem));
  const bound = (variant: number, members: readonly IcePiece[]): BoundedBatch => {
    const geometry = geometries.get(variant)!;
    return { bound: brashBounds(geometry, members), instances: members.length, triangles: geometry.index!.count / 3 * members.length };
  };
  const evaluate = (cellSize: number | null, batches: BoundedBatch[]): BrashCandidate => {
    const total = empty();
    let peakDraws = 0, peakTriangles = 0;
    const samples = views.map((view, index) => {
      const visible = empty(), frustum = frusta[index]!;
      for (const batch of batches) {
        if (!frustum.intersectsSphere(batch.bound)) continue;
        visible.batches++;
        visible.instances += batch.instances;
        visible.triangles += batch.triangles;
      }
      total.batches += visible.batches;
      total.instances += visible.instances;
      total.triangles += visible.triangles;
      peakDraws = Math.max(peakDraws, visible.batches);
      peakTriangles = Math.max(peakTriangles, visible.triangles);
      return { label: view.label, visible };
    });
    return { cellSize, residentBatches: batches.length, residentInstances: pieces.length, views: samples, total, peakDraws, peakTriangles };
  };
  try {
    const baseline = evaluate(null, [...families].map(([variant, members]) => bound(variant, members)));
    return [baseline, ...[...new Set(sizes)].sort((a, b) => a - b).map(size =>
      evaluate(size, partitionIce(pieces, size).map(c => bound(c.variant, c.pieces))))];
  } finally {
    for (const geometry of geometries.values()) geometry.dispose();
  }
}

/**
 * Select the fewest candidate triangles within explicit draw and residency
 * budgets. Never choose a candidate that increases peak triangles or total
 * triangles compared with baseline. A tie stays with the simpler architecture.
 * null means no candidate satisfies both budgets, not a silently relaxed limit.
 */
export function selectBrashCandidate(candidates: readonly BrashCandidate[], budget: BrashBudget): BrashCandidate | null {
  if (![budget.maxVisibleDraws, budget.maxResidentBatches].every(n => Number.isSafeInteger(n) && n >= 0)) throw new RangeError('Invalid brash budget');
  const baseline = candidates.find(c => c.cellSize === null);
  if (!baseline) throw new RangeError('Missing brash baseline');
  const allowed = candidates.filter(c => c.peakDraws <= budget.maxVisibleDraws &&
    c.residentBatches <= budget.maxResidentBatches &&
    c.peakTriangles <= baseline.peakTriangles && c.total.triangles <= baseline.total.triangles);
  return allowed.sort((a, b) => a.total.triangles - b.total.triangles ||
    a.total.batches - b.total.batches || a.residentBatches - b.residentBatches ||
    (b.cellSize ?? Infinity) - (a.cellSize ?? Infinity))[0] ?? null;
}
