import { Box3, Frustum, Vector3, type Sphere } from 'three';

/** Counts geometric queries, not CPU milliseconds, GPU work or bytes uploaded. */
export interface BrashCullWork {
  boxes: number;
  spheres: number;
  selected: number;
}

interface Branch {
  box: Box3;
  first: number;
  end: number;
  left?: Branch;
  right?: Branch;
}

/** Small families remain on the existing linear path. */
export const BRASH_CULL_MIN = 32;
export const BRASH_CULL_LEAF = 8;

/**
 * Static spatial hierarchy over conservative animated instance spheres.
 * Nodes enclose the *spheres*, not merely the rest positions or their centres.
 * An excluded box therefore cannot contain a sphere passing the existing
 * per-instance frustum predicate. Leaves use that identical predicate.
 *
 * Sorting is confined to construction. The returned list is always in the
 * original source order, preserving matrix/colour compaction and replay.
 * No per-frame sorting, geometry, draw batches or temporary arrays.
 * The input spheres are borrowed and must remain unchanged after construction.
 */
export class BrashCullIndex {
  private readonly order: number[];
  private readonly selected: Uint8Array;
  private readonly root?: Branch;
  // Bounds are immutable for this index's lifetime. Keep one exact view
  // snapshot; never reuse an approximate or stale visibility decision.
  private readonly previousFrustum = new Frustum();
  private readonly previousSelection: number[] = [];
  private hasPrevious = false;
  readonly work: BrashCullWork = { boxes: 0, spheres: 0, selected: 0 };

  constructor(private readonly bounds: readonly Sphere[], leafSize = BRASH_CULL_LEAF) {
    if (!Number.isSafeInteger(leafSize) || leafSize < 1) throw new RangeError('Invalid brash cull leaf size');
    this.order = Array.from({ length: bounds.length }, (_, i) => i);
    this.selected = new Uint8Array(bounds.length);
    if (bounds.length >= BRASH_CULL_MIN) this.root = this.build(0, bounds.length, leafSize);
  }

  private build(first: number, end: number, leafSize: number): Branch {
    const box = new Box3(), centre = new Box3(), lo = new Vector3(), hi = new Vector3();
    for (let i = first; i < end; i++) {
      const sphere = this.bounds[this.order[i]!]!;
      centre.expandByPoint(sphere.center);
      lo.copy(sphere.center).addScalar(-sphere.radius);
      hi.copy(sphere.center).addScalar(sphere.radius);
      box.expandByPoint(lo); box.expandByPoint(hi);
    }
    // A conservative rounding allowance also covers large world coordinates.
    box.expandByScalar(1e-6 + Math.max(
      Math.abs(box.min.x), Math.abs(box.min.y), Math.abs(box.min.z),
      Math.abs(box.max.x), Math.abs(box.max.y), Math.abs(box.max.z),
    ) * Number.EPSILON * 16);
    const branch: Branch = { box, first, end };
    if (end - first <= leafSize) return branch;
    const size = centre.getSize(new Vector3());
    const axis = size.x >= size.z ? 'x' : 'z';
    const sorted = this.order.slice(first, end).sort((a, b) =>
      this.bounds[a]!.center[axis] - this.bounds[b]!.center[axis] || a - b);
    for (let i = 0; i < sorted.length; i++) this.order[first + i] = sorted[i]!;
    const middle = first + Math.floor((end - first) / 2);
    branch.left = this.build(first, middle, leafSize);
    branch.right = this.build(middle, end, leafSize);
    return branch;
  }

  private visit(branch: Branch, frustum: Frustum) {
    this.work.boxes++;
    if (!frustum.intersectsBox(branch.box)) return;
    if (branch.left && branch.right) {
      this.visit(branch.left, frustum);
      this.visit(branch.right, frustum);
      return;
    }
    for (let i = branch.first; i < branch.end; i++) {
      const index = this.order[i]!;
      this.work.spheres++;
      if (frustum.intersectsSphere(this.bounds[index]!)) this.selected[index] = 1;
    }
  }

  /** Writes the exact linear reference result into caller-owned scratch space. */
  select(frustum: Frustum, into: number[]): BrashCullWork {
    into.length = 0;
    this.work.boxes = this.work.spheres = this.work.selected = 0;
    // Camera objects and their planes are mutable. Compare coefficients, not
    // object identity, and retain an independent snapshot/output. This also
    // covers animated pieces because their bounds enclose the entire motion.
    if (this.hasPrevious && frustum.planes.every((plane, i) => plane.equals(this.previousFrustum.planes[i]!))) {
      for (const index of this.previousSelection) into.push(index);
      this.work.selected = into.length;
      return this.work;
    }
    if (this.root) {
      this.selected.fill(0);
      this.visit(this.root, frustum);
      for (let i = 0; i < this.selected.length; i++) if (this.selected[i]) into.push(i);
    } else {
      for (let i = 0; i < this.bounds.length; i++) {
        this.work.spheres++;
        if (frustum.intersectsSphere(this.bounds[i]!)) into.push(i);
      }
    }
    this.previousFrustum.copy(frustum);
    this.hasPrevious = true;
    this.previousSelection.length = 0;
    for (const index of into) this.previousSelection.push(index);
    this.work.selected = into.length;
    return this.work;
  }
}
