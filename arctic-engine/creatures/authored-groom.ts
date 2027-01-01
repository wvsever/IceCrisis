import { Vector3, type BufferGeometry } from 'three';

/** Same standing-height boundary as the existing shell and AR-02 root sampler. */
export const MIN_GROOM_STAND = 0.0015;
export interface AuthoredGroom {
  readonly vectors: readonly Vector3[];
  readonly standing: Float32Array;
  readonly clumping: Float32Array;
}

/** Read the Factory's existing metre-valued uv1.xy/uv2.x groom and uv2.y
 * clumping. No source mutation. Only completely absent channels use legacy
 * grooming; malformed or partial authored channels must not silently do so. */
export function readAuthoredGroom(geometry: BufferGeometry): AuthoredGroom | null {
  const { position, normal, uv1, uv2 } = geometry.attributes;
  if (!uv1 && !uv2) return null;
  if (!position || !normal || !uv1 || !uv2 || normal.itemSize !== 3 ||
      uv1.itemSize !== 2 || uv2.itemSize !== 2 ||
      [normal, uv1, uv2].some(a => a.count !== position.count))
    throw Error('Invalid authored coat groom attributes');
  const vectors: Vector3[] = [], standing = new Float32Array(position.count), clumping = new Float32Array(position.count);
  const n = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const v = new Vector3(uv1.getX(i), uv1.getY(i), uv2.getX(i));
    n.set(normal.getX(i), normal.getY(i), normal.getZ(i));
    const clump = uv2.getY(i);
    if (![v.x, v.y, v.z, n.x, n.y, n.z, clump].every(Number.isFinite) || n.lengthSq() < 1e-12)
      throw Error('Invalid authored coat groom vertex ' + i);
    standing[i] = Math.max(0, n.normalize().dot(v));
    clumping[i] = Math.min(1, Math.max(0, clump));
    vectors.push(v);
  }
  return { vectors, standing, clumping };
}

/** Conservative mask: a triangle touching bare skin cannot seed locks. */
export function groomTriangleWeight(groom: AuthoredGroom, i: number, j: number, k: number, area: number): number {
  const a = groom.standing[i]!, b = groom.standing[j]!, c = groom.standing[k]!;
  if (Math.min(a, b, c) <= MIN_GROOM_STAND) return 0;
  // Preserve the live renderer's preference for more roots on short fur,
  // but use the mean height, not vertex ordering.
  return area * (0.75 + 0.022 / ((a + b + c) / 3 + 0.006));
}

/** First positive cumulative interval containing a sample in [0,total).
 * Strict comparison skips zero-area/bare triangles, including a leading plateau. */
export function groomFaceAt(sums: Float64Array, sample: number): number {
  if (!sums.length || !(sample >= 0 && sample < sums[sums.length - 1]!))
    throw Error('Invalid coat root sample or empty groom');
  let lo = 0, hi = sums.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sums[mid]! <= sample) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** Follow the interpolated authored direction; keep a positive normal
 * component when neighboring tangent vectors cancel at a seam. */
export function blendGroomDirection(groom: AuthoredGroom, ids: readonly number[], weights: readonly number[], normal: Vector3, result: Vector3): number {
  result.set(0, 0, 0);
  let length = 0;
  for (let i = 0; i < ids.length; i++) {
    const v = groom.vectors[ids[i]!]!, w = weights[i]!;
    result.addScaledVector(v, w);
    length += v.length() * w;
  }
  result.addScaledVector(normal, Math.max(0, MIN_GROOM_STAND - result.dot(normal)));
  result.normalize();
  return length;
}
