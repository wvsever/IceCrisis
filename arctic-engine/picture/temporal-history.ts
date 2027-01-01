import type { Node } from 'three/webgpu';
import { float, mix, vec3 } from 'three/tsl';

type RGB = readonly [number, number, number];
type Scalar = Node<'float'>;
type Colour = Node<'vec3'>;

/** Positive linear view-space depth in metres, measured in the PREVIOUS
 * camera for both samples. No raw device-depth comparisons. */
export interface HistorySettings {
  readonly absoluteDepthTolerance: number;
  readonly relativeDepthTolerance: number;
  /** Fraction of history to retain, strictly below one. */
  readonly historyWeight: number;
}

export interface HistoryInputs {
  readonly current: RGB;
  readonly history: RGB;
  readonly minimum: RGB;
  readonly maximum: RGB;
  readonly expectedPreviousDepth: number;
  readonly sampledPreviousDepth: number;
  /** 1 only for a valid reprojection of a tracked surface. */
  readonly valid: number;
  /** 1 only for matching, trusted current and previous coverage. */
  readonly surfaceMatch: number;
  /** 0 = stable, 1 = fully reactive. Unknown coverage must reject. */
  readonly reactive: number;
}

/** Limit to representable, non-negative linear half-float scene radiance.
 * Never apply this to a display-transformed or film-encoded picture. */
const HDR_MAX = 65504;
const DEPTH_MAX = 1e20;
const range = (n: number, max: number) => Number.isFinite(n) && n >= 0 && n <= max;
const depth = (n: number) => range(n, DEPTH_MAX) && n > 0;
const colour = (c: RGB) => c.every(n => range(n, HDR_MAX));

export function validateHistorySettings(s: HistorySettings): void {
  if (!range(s.absoluteDepthTolerance, DEPTH_MAX) ||
      !range(s.relativeDepthTolerance, 1) ||
      !range(s.historyWeight, 1) || s.historyWeight === 1)
    throw Error('Invalid temporal history settings');
}

/** CPU reference. Bounds must come from the current frame in linear HDR,
 * include the centre and exclude invalid/unrelated surfaces. The caller
 * owns history generation, sampling and coverage; this function cannot
 * infer object identity or validate a texture lookup. */
export function resolveHistory(i: HistoryInputs, s: HistorySettings): { colour: RGB; weight: number } {
  validateHistorySettings(s);
  const current: RGB = colour(i.current) ? i.current : [0, 0, 0];
  const rejected = { colour: current, weight: 0 };
  if (!colour(i.current) || !colour(i.history) || !colour(i.minimum) || !colour(i.maximum) ||
      i.valid !== 1 || i.surfaceMatch !== 1 || !range(i.reactive, 1) ||
      !depth(i.expectedPreviousDepth) || !depth(i.sampledPreviousDepth)) return rejected;
  const { minimum: lo, maximum: hi } = i;
  for (const k of [0, 1, 2] as const)
    if (lo[k] > current[k] || current[k] > hi[k]) return rejected;
  const tolerance = s.absoluteDepthTolerance + s.relativeDepthTolerance * i.expectedPreviousDepth;
  if (Math.abs(i.sampledPreviousDepth - i.expectedPreviousDepth) > tolerance) return rejected;
  const weight = s.historyWeight * (1 - i.reactive);
  const channel = (k: 0 | 1 | 2) => current[k] +
    (Math.min(hi[k], Math.max(lo[k], i.history[k])) - current[k]) * weight;
  return { colour: [channel(0), channel(1), channel(2)], weight };
}

export interface HistoryNodeInputs {
  readonly current: Colour;
  readonly history: Colour;
  readonly minimum: Colour;
  readonly maximum: Colour;
  readonly expectedPreviousDepth: Scalar;
  readonly sampledPreviousDepth: Scalar;
  readonly valid: Scalar;
  readonly surfaceMatch: Scalar;
  readonly reactive: Scalar;
}

/** TSL equivalent of the reference. Caller supplies already sampled
 * inputs (or safe defaults): never sample an invalid UV using this
 * function as the sole guard. Exact point depth and surface coverage
 * must correspond to the same history footprint as the colour.
 * Invalid data is selected out BEFORE mixing; zero times NaN is not safe.
 * No storage, history allocation, jitter, or live pipeline activation. */
export function resolveHistoryNode(i: HistoryNodeInputs, s: HistorySettings) {
  validateHistorySettings(s);
  const inRange = (v: Scalar, max: number) => v.greaterThanEqual(0).and(v.lessThanEqual(max));
  const inDepth = (v: Scalar) => v.greaterThan(0).and(v.lessThanEqual(DEPTH_MAX));
  const inColour = (c: Colour) => inRange(c.x, HDR_MAX).and(inRange(c.y, HDR_MAX)).and(inRange(c.z, HDR_MAX));
  const currentOK = inColour(i.current).toVar();
  const current = currentOK.select(i.current, vec3(0)).toVar();
  const inside = (v: Scalar, lo: Scalar, hi: Scalar) => v.greaterThanEqual(lo).and(v.lessThanEqual(hi));
  const boundsOK = inside(current.x, i.minimum.x, i.maximum.x)
    .and(inside(current.y, i.minimum.y, i.maximum.y))
    .and(inside(current.z, i.minimum.z, i.maximum.z));
  const tolerance = i.expectedPreviousDepth.mul(s.relativeDepthTolerance).add(s.absoluteDepthTolerance);
  const depthOK = inDepth(i.expectedPreviousDepth).and(inDepth(i.sampledPreviousDepth))
    .and(i.sampledPreviousDepth.sub(i.expectedPreviousDepth).abs().lessThanEqual(tolerance));
  const valid = currentOK.and(inColour(i.history)).and(inColour(i.minimum)).and(inColour(i.maximum))
    .and(boundsOK).and(depthOK).and(i.valid.equal(1)).and(i.surfaceMatch.equal(1))
    .and(inRange(i.reactive, 1)).toVar();
  const clipped = i.history.max(i.minimum).min(i.maximum);
  const history = valid.select(clipped, current).toVar();
  const reactive = valid.select(i.reactive, float(1));
  const weight = float(s.historyWeight).mul(float(1).sub(reactive)).toVar();
  return { colour: mix(current, history, weight), weight };
}
