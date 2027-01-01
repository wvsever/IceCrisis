import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Int8BufferAttribute } from 'three';

/** Close-range child ribbons share a single posed guide. This is a geometric
 * fibre proxy, not independently skinned roots or independent simulation. */
export const CLOSE_FIBRES = 3;
export const FIBRE_ENTER = 2.5;
export const FIBRE_EXIT = 3.2;
export function fineFibres(distance: number, previouslyFine: boolean, enabled: boolean, primary: boolean): boolean {
  return enabled && primary && Number.isFinite(distance) && distance >= 0 &&
    distance < (previouslyFine ? FIBRE_EXIT : FIBRE_ENTER);
}

/** Central ribbon first, then its two children. Every instance is one stable
 * guide index. The geometry is constant-size apart from the guide ID stream;
 * unlike duplicating vertex/index data per guide, it has no expanded topology.
 * The low-detail draw range always addresses just the original centre ribbon. */
export function guideFibreGeometry(capacity: number, primary: boolean): InstancedBufferGeometry {
  if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 262144) throw Error('Invalid guide capacity');
  const g = new InstancedBufferGeometry(), vertices: number[] = [], indices: number[] = [];
  const children = primary ? [0, -1, 1] : [0];
  const rows = primary ? [0, 0.36, 0.7] : [0, 0.7];
  for (const child of children) {
    const start = vertices.length / 3;
    for (const t of rows) vertices.push(-1, t, child, 1, t, child);
    vertices.push(0, 1, child);
    for (let i = 0; i < rows.length - 1; i++) {
      const p = start + i * 2;
      indices.push(p, p + 1, p + 2, p + 2, p + 1, p + 3);
    }
    const p = start + (rows.length - 1) * 2;
    indices.push(p, p + 1, p + 2);
  }
  const up = new Int8Array(vertices.length / 3 * 4);
  for (let i = 1; i < up.length; i += 4) up[i] = 127;
  g.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  g.setAttribute('normal', new Int8BufferAttribute(up, 4, true));
  g.setAttribute('guideIndex', new InstancedBufferAttribute(Float32Array.from({ length: capacity }, (_, i) => i), 1));
  g.setIndex(indices);
  g.instanceCount = 0;
  g.setDrawRange(0, primary ? 15 : 9);
  return g;
}

/** Never draw a guide beyond the posed prefix or an unavailable child ribbon. */
export function drawGuideFibres(g: InstancedBufferGeometry, count: number, primary: boolean, fine: boolean): number {
  const capacity = g.getAttribute('guideIndex').count;
  const indices = (primary ? 15 : 9) * (fine ? CLOSE_FIBRES : 1);
  if (!Number.isSafeInteger(count) || count < 0 || count > capacity ||
      (fine && !primary) || indices > g.index!.count) throw Error('Invalid guide fibre draw range');
  g.instanceCount = count;
  g.setDrawRange(0, indices);
  return count * (fine ? CLOSE_FIBRES : 1);
}
