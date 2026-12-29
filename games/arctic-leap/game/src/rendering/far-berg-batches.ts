import { Box3, Sphere, type BufferGeometry, type Frustum } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface FarBergBatch {
  readonly members: readonly number[];
  readonly geometry: BufferGeometry;
  readonly triangles: number;
}

/**
 * Candidate for opaque, world-space distant iceberg geometry with one shared
 * material. The inputs remain owned by the caller. Only merged geometries
 * belong to this candidate; singleton geometry is borrowed.
 *
 * No vertex decimation, transform, attribute conversion or shader changes.
 * Group nearest remaining centres first, with source-order tie breaking.
 * The combined sphere encloses every original culling sphere, preserving
 * conservative independent-frustum visibility for main and mirror cameras.
 * This is not activated in Scenery until equivalent-quality render evidence
 * and a representative draw/triangle tradeoff have been reviewed.
 */
export class FarBergBatches {
  readonly batches: readonly FarBergBatch[];
  private readonly owned: BufferGeometry[] = [];

  constructor(source: readonly BufferGeometry[], maxSize: number) {
    if (!Number.isSafeInteger(maxSize) || maxSize < 1) throw new RangeError('Invalid iceberg batch size');
    const spheres = source.map(geometry => {
      if (!geometry.index) throw new Error('Distant iceberg geometry must be indexed');
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      return geometry.boundingSphere!;
    });
    const remaining = source.map((_, i) => i), batches: FarBergBatch[] = [];
    try {
      while (remaining.length) {
        const first = remaining.shift()!, members = [first];
        const centre = spheres[first]!.center;
        // Anchor each group to its first member, avoiding long chains of
        // spatially distant geometry. No random or frame-dependent decisions.
        while (remaining.length && members.length < maxSize) {
          let nearest = 0, distance = Infinity;
          for (let i = 0; i < remaining.length; i++) {
            const d = centre.distanceToSquared(spheres[remaining[i]!]!.center);
            if (d < distance) { distance = d; nearest = i; }
          }
          members.push(remaining.splice(nearest, 1)[0]!);
        }
        members.sort((a, b) => a - b);
        let geometry = source[first]!;
        if (members.length > 1) {
          const merged = mergeGeometries(members.map(i => source[i]!), false);
          if (!merged) throw new Error('Incompatible distant iceberg geometry');
          this.owned.push(merged);
          geometry = merged;
          const box = new Box3(), extent = new Box3();
          for (const i of members) box.union(spheres[i]!.getBoundingBox(extent));
          // Enclose complete original spheres, not only their vertices.
          const bound = box.getBoundingSphere(new Sphere());
          const magnitude = Math.max(1, bound.radius, bound.center.length());
          bound.radius += magnitude * Number.EPSILON * 32;
          geometry.boundingSphere = bound;
        }
        batches.push({ members, geometry, triangles: geometry.index!.count / 3 });
      }
    } catch (error) {
      this.dispose();
      throw error;
    }
    this.batches = batches;
  }

  /** Candidate counts using the same bounding-sphere predicate as Three's
   * ordinary mesh frustum culling. Not renderer counters or measured time. */
  visible(frustum: Frustum) {
    let draws = 0, triangles = 0;
    for (const batch of this.batches) {
      if (!frustum.intersectsSphere(batch.geometry.boundingSphere!)) continue;
      draws++; triangles += batch.triangles;
    }
    return { draws, triangles };
  }

  dispose() {
    for (const geometry of this.owned) geometry.dispose();
    this.owned.length = 0;
  }
}
