import { Vector4, type Matrix4 } from 'three';
import type { Node } from 'three/webgpu';
import { float, vec2, vec4 } from 'three/tsl';
import { CLIP_W_EPSILON } from './temporal-reprojection.ts';

type UV = readonly [number, number];
type Clip = readonly [number, number, number, number];
type Scalar = Node<'float'>;
const MAX_DEPTH = 1e20;
/** Exact integer identity in float32, not a half-float or filtered channel. */
export const MAX_TEMPORAL_SURFACE_ID = 16777215;
const unit = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1;
const inside = (v: number) => unit(v) && v < 1;
const trustedId = (id: number) => Number.isSafeInteger(id) && id > 0 && id <= MAX_TEMPORAL_SURFACE_ID;

export interface MotionCoverage {
  /** Stable nonzero identity; zero denotes untracked coverage. */
  readonly surfaceId: number;
  /** Exact predecessor exists, same topology/sample identity, no reset. */
  readonly tracked: number;
  /** Appearance change, coverage uncertainty or effect reactivity. */
  readonly reactive: number;
}

export interface MotionSample {
  readonly previousUV: UV;
  /** Current minus previous top-left normalized UV. */
  readonly velocity: UV;
  readonly expectedPreviousDepth: number;
  readonly valid: number;
  readonly surfaceId: number;
  readonly reactive: number;
}

const rejected = (): MotionSample => ({
  previousUV: [0, 0], velocity: [0, 0], expectedPreviousDepth: 0,
  valid: 0, surfaceId: 0, reactive: 1,
});

/** A corresponding previous position is supplied by the actual geometry
 * producer (rigid, skinned or procedural). Interpolate homogeneous clip
 * coordinates, not already-divided UVs. Both projections use standard
 * WebGPU depth. Previous inverse projection must be the exact submitted
 * projection, including its jitter. Never infer tracking from object type. */
export function rasterMotion(currentUV: UV, previousClip: Clip, previousInverseProjection: Matrix4,
  coverage: MotionCoverage): MotionSample {
  if (!currentUV.every(inside) || !previousClip.every(Number.isFinite) ||
      !previousInverseProjection.elements.every(Number.isFinite) ||
      !trustedId(coverage.surfaceId) || coverage.tracked !== 1 || !unit(coverage.reactive)) return rejected();
  const [x,y,z,w] = previousClip;
  if (w <= CLIP_W_EPSILON) return rejected();
  const ndc = [x/w,y/w,z/w] as const;
  const previousUV: UV = [0.5+0.5*ndc[0],0.5-0.5*ndc[1]];
  if (!previousUV.every(inside) || !inside(ndc[2])) return rejected();
  const view = new Vector4(...ndc,1).applyMatrix4(previousInverseProjection);
  if (!Number.isFinite(view.w) || view.w <= CLIP_W_EPSILON) return rejected();
  const depth = -view.z/view.w;
  if (!Number.isFinite(depth) || depth <= 0 || depth > MAX_DEPTH) return rejected();
  return { previousUV, velocity:[currentUV[0]-previousUV[0],currentUV[1]-previousUV[1]],
    expectedPreviousDepth:depth, valid:1, surfaceId:coverage.surfaceId, reactive:coverage.reactive };
}

/** Current and previous identities must be exact and from the same
 * generation. The caller must enforce point sampling and footprint coverage. */
export function temporalSurfaceMatch(current: number, previous: number): number {
  return trustedId(current) && trustedId(previous) && current === previous ? 1 : 0;
}

export interface MotionCoverageNodes {
  readonly surfaceId: Scalar;
  readonly tracked: Scalar;
  readonly reactive: Scalar;
}

const validIdNode = (v: Scalar) => v.greaterThan(0).and(v.lessThanEqual(MAX_TEMPORAL_SURFACE_ID)).and(v.equal(v.floor()));
export function temporalSurfaceMatchNode(current: Scalar, previous: Scalar) {
  return validIdNode(current).and(validIdNode(previous)).and(current.equal(previous)).select(float(1),float(0));
}

/** GPU per-fragment motion/coverage kernel. The producer must supply a
 * finite inverse projection uniform and corresponding previous clip varying.
 * Pass screenUV from the current raster; do not reconstruct motion from an
 * unrelated current/previous object or use this on untracked transparency.
 * No textures are sampled here. Rejected outputs are safe defaults. */
export function rasterMotionNode(currentUV: Node<'vec2'>, previousClip: Node<'vec4'>,
  previousInverseProjection: Node<'mat4'>, coverage: MotionCoverageNodes) {
  const clip = previousClip.toVar();
  const ndc = clip.xyz.div(clip.w.max(CLIP_W_EPSILON)).toVar();
  const uv = vec2(ndc.x.mul(0.5).add(0.5),float(0.5).sub(ndc.y.mul(0.5))).toVar();
  const view = previousInverseProjection.mul(vec4(ndc,1)).toVar();
  const depth = view.z.negate().div(view.w.max(CLIP_W_EPSILON)).toVar();
  const inRange = (v: Scalar) => v.greaterThanEqual(0).and(v.lessThan(1));
  const valid = inRange(currentUV.x).and(inRange(currentUV.y))
    .and(clip.w.greaterThan(CLIP_W_EPSILON))
    .and(inRange(uv.x)).and(inRange(uv.y)).and(inRange(ndc.z))
    .and(view.w.greaterThan(CLIP_W_EPSILON)).and(depth.greaterThan(0)).and(depth.lessThanEqual(MAX_DEPTH))
    .and(validIdNode(coverage.surfaceId)).and(coverage.tracked.equal(1))
    .and(coverage.reactive.greaterThanEqual(0)).and(coverage.reactive.lessThanEqual(1)).toVar();
  return {
    previousUV:valid.select(uv,vec2(0)),
    velocity:valid.select(currentUV.sub(uv),vec2(0)),
    expectedPreviousDepth:valid.select(depth,float(0)),
    valid:valid.select(float(1),float(0)),
    surfaceId:valid.select(coverage.surfaceId,float(0)),
    reactive:valid.select(coverage.reactive,float(1)),
  };
}
