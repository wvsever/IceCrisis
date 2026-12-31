import { Vector3, type BufferGeometry } from 'three';
import { hasNodeGroom } from './fur-node-skin';

/** Rest-space sample contract. All vectors are in the authored skin's local
 * frame. No source geometry changes. Skinning and guide simulation consumers
 * can use triangle vertex indices and barycentric coordinates. */
export interface StrandRoot {
  readonly vertices: readonly [number, number, number];
  readonly barycentric: readonly [number, number, number];
  readonly root: Vector3;
  readonly normal: Vector3;
  readonly groom: Vector3;
  readonly side: Vector3;
  readonly guard: boolean;
  readonly halfWidth: number;
}
const standing = 0.0015; // same bare-region boundary as fur-base.ts
const unit = (seed: number, index: number, lane: number) => {
  let x = (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(lane + 1, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
interface Face { vertices: [number, number, number]; end: number }
const finite = (v: Vector3) => [v.x, v.y, v.z].every(Number.isFinite);

/** Area-weighted, stable-prefix root sampling. A conservative mask excludes
 * triangles touching bare skin; no fibers on the pads, nose or eyelids are
 * implied by a neighboring hairy vertex. Density increases with authored
 * standing height, not vertex tessellation. Seed and source order are part
 * of identity; do not compare prefixes across distinct mesh revisions. */
export function sampleStrandRoots(skin: BufferGeometry, count: number, seed: number): StrandRoot[] {
  if (!Number.isSafeInteger(count) || count < 0 || count > 262144 || !Number.isSafeInteger(seed))
    throw Error('Invalid strand count or seed');
  if (!hasNodeGroom(skin)) throw Error('Strands require authored groom');
  const p = skin.getAttribute('position'), n = skin.getAttribute('normal');
  const xy = skin.getAttribute('uv1'), zw = skin.getAttribute('uv2');
  const positions: Vector3[] = [], normals: Vector3[] = [], grooms: Vector3[] = [];
  for (let i = 0; i < p.count; i++) {
    const root = new Vector3(p.getX(i), p.getY(i), p.getZ(i));
    const normal = new Vector3(n.getX(i), n.getY(i), n.getZ(i));
    const groom = new Vector3(xy.getX(i), xy.getY(i), zw.getX(i));
    if (!finite(root) || !finite(normal) || !finite(groom) || normal.lengthSq() < 1e-12)
      throw Error('Invalid strand source vertex ' + i);
    positions.push(root); normals.push(normal.normalize()); grooms.push(groom);
  }
  const index = skin.index, length = index?.count ?? p.count;
  if (length % 3 !== 0) throw Error('Invalid strand triangle count');
  const faces: Face[] = [];
  let total = 0;
  for (let i = 0; i < length; i += 3) {
    const vertices: [number, number, number] = [index?.getX(i) ?? i, index?.getX(i + 1) ?? i + 1, index?.getX(i + 2) ?? i + 2];
    if (vertices.some(v => !Number.isInteger(v) || v < 0 || v >= p.count)) throw Error('Invalid strand index');
    const heights = vertices.map(v => normals[v]!.dot(grooms[v]!));
    if (heights.some(h => h <= standing)) continue;
    const [a,b,c] = vertices.map(v => positions[v]!);
    const area = b!.clone().sub(a!).cross(c!.clone().sub(a!)).length() * 0.5;
    const density = Math.min(1, heights.reduce((s,h) => s + h, 0) / 3 / 0.02);
    const weight = area * density;
    if (!Number.isFinite(weight)) throw Error('Invalid strand area');
    if (weight <= 0) continue;
    total += weight;
    if (!Number.isFinite(total)) throw Error('Invalid cumulative strand area');
    faces.push({ vertices, end: total });
  }
  if (!faces.length) return [];
  const roots: StrandRoot[] = [];
  // A bounded number of deterministic candidates; cancellation of opposite
  // interpolated normals/groom at a sharp seam cannot emit an invalid fiber.
  for (let i = 0; roots.length < count && i < count * 4; i++) {
    const target = unit(seed, i, 0) * total;
    let lo = 0, hi = faces.length - 1;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (target < faces[mid]!.end) hi = mid; else lo = mid + 1; }
    const { vertices } = faces[lo]!;
    const s = Math.sqrt(unit(seed, i, 1)), t = unit(seed, i, 2);
    const barycentric: [number, number, number] = [1-s, s*(1-t), s*t];
    const blend = (values: Vector3[]) => new Vector3()
      .addScaledVector(values[vertices[0]]!, barycentric[0])
      .addScaledVector(values[vertices[1]]!, barycentric[1])
      .addScaledVector(values[vertices[2]]!, barycentric[2]);
    const normal = blend(normals), groom = blend(grooms);
    if (normal.lengthSq() < 1e-12 || groom.dot(normal.normalize()) <= standing) continue;
    const guard = unit(seed, i, 3) < 0.18;
    groom.multiplyScalar(guard ? 0.85 + unit(seed, i, 4)*0.15 : 0.40 + unit(seed, i, 4)*0.30);
    const side = normal.clone().cross(groom);
    if (side.lengthSq() < 1e-12) {
      const axis = Math.abs(normal.x) < 0.8 ? new Vector3(1,0,0) : new Vector3(0,1,0);
      side.crossVectors(normal, axis);
    }
    side.normalize();
    // Distinct fine fiber widths, not broad card widths; illustrative values,
    // pending optical and physical-device qualification.
    const halfWidth = (guard ? 0.00018 : 0.00010) * (0.8 + unit(seed, i, 5)*0.4);
    roots.push({ vertices, barycentric, root: blend(positions), normal, groom, side, guard, halfWidth });
  }
  // Do not silently return a partially allocated coat (except wholly bare).
  if (roots.length !== count) throw Error('Insufficient valid interpolated strand roots');
  return roots;
}
