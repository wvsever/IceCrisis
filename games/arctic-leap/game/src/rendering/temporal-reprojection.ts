import { Matrix4, Vector4, WebGPUCoordinateSystem, type Camera } from 'three';
import type { Node } from 'three/webgpu';
import { float, vec2, vec4 } from 'three/tsl';

/** Standard, non-reversed WebGPU depth, top-left normalized texture UV.
 * The far-plane/clear value 1 is intentionally excluded. */
export const CLIP_W_EPSILON = 1e-6;
type UV = readonly [number, number];
type Scalar = Node<'float'>;

export function nativeClipMatrix(camera: Camera): Matrix4 | null {
  if (camera.coordinateSystem !== WebGPUCoordinateSystem) return null;
  const clip = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const determinant = clip.determinant();
  return finiteMatrix(clip) && Number.isFinite(determinant) && determinant !== 0 ? clip : null;
}

function finiteMatrix(matrix: Matrix4) { return matrix.elements.every(Number.isFinite); }

/** Previous clip = previous VP * inverse(current VP) * current clip.
 * Homogeneous scaling cancels during the final perspective divide.
 * Caller supplies actual submitted matrices, including jitter if enabled. */
export function clipReprojection(current: Matrix4, previous: Matrix4): Matrix4 | null {
  if (!finiteMatrix(current) || !finiteMatrix(previous)) return null;
  const a = current.determinant(), b = previous.determinant();
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === 0 || b === 0) return null;
  const result = previous.clone().multiply(current.clone().invert());
  return finiteMatrix(result) ? result : null;
}

const inside = (v: number) => Number.isFinite(v) && v >= 0 && v < 1;
export interface StaticReprojection {
  previousUV: UV;
  /** current UV minus previous UV; subtract this vector to fetch history. */
  velocity: UV;
  previousDepth: number;
}

/** Reference for static world points only; not a visibility/depth test.
 * Null means invalid history lookup. Dynamic/deforming surfaces, transparent
 * pixels and sky need their own motion/coverage inputs; never trust this
 * mapping on them merely because it lands inside the previous viewport. */
export function reprojectStatic(uv: UV, depth: number, transform: Matrix4): StaticReprojection | null {
  if (!uv.every(inside) || !inside(depth) || !finiteMatrix(transform)) return null;
  const p = new Vector4(2*uv[0]-1, 1-2*uv[1], depth, 1).applyMatrix4(transform);
  if (![p.x,p.y,p.z,p.w].every(Number.isFinite) || p.w <= CLIP_W_EPSILON) return null;
  const u = 0.5+0.5*p.x/p.w, v = 0.5-0.5*p.y/p.w, d = p.z/p.w;
  if (!inside(u) || !inside(v) || !inside(d)) return null;
  return { previousUV:[u,v], velocity:[uv[0]-u,uv[1]-v], previousDepth:d };
}

/** TSL mapping of one current depth sample. Validity is geometric only.
 * Inputs must be finite UV/depth and a validated clip transform. Invalid
 * candidates are zeroed, never sampled at a clamped edge. The guarded divide
 * also keeps rejected behind-camera/near-zero-w points from producing NaNs
 * under ordinary finite camera transforms. */
export function staticReprojectionNode(uv: Node<'vec2'>, depth: Scalar, transform: Node<'mat4'>) {
  const clip = transform.mul(vec4(uv.x.mul(2).sub(1),float(1).sub(uv.y.mul(2)),depth,1)).toVar();
  const ndc = clip.xyz.div(clip.w.max(CLIP_W_EPSILON)).toVar();
  const previous = vec2(ndc.x.mul(0.5).add(0.5),float(0.5).sub(ndc.y.mul(0.5))).toVar();
  const inRange = (v: Scalar) => v.greaterThanEqual(0).and(v.lessThan(1));
  const valid = inRange(uv.x).and(inRange(uv.y)).and(inRange(depth))
    .and(clip.w.greaterThan(CLIP_W_EPSILON))
    .and(inRange(previous.x)).and(inRange(previous.y)).and(inRange(ndc.z)).toVar();
  return {
    previousUV: valid.select(previous,vec2(0)),
    velocity: valid.select(uv.sub(previous),vec2(0)),
    previousDepth: valid.select(ndc.z,float(0)),
    valid: valid.select(float(1),float(0)),
  };
}
