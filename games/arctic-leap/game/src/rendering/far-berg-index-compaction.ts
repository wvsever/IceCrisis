import { BufferAttribute, DynamicDrawUsage, type BufferGeometry, type Frustum, type Sphere } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

interface Span { readonly first: number; readonly end: number; readonly sphere: Sphere }

/**
 * Experimental single-view submission for static, opaque, world-space
 * iceberg meshes with a common material. Merge vertices once, retain the
 * immutable remapped index stream, and compact only visible index spans.
 * No source geometry ownership transfer. The caller must disable mesh-level
 * frustum culling and use the exact camera frustum for this view.
 *
 * One instance belongs to one view/in-flight submission sequence; do not
 * overwrite its mutable indices for another pass while they are in use.
 * Not enabled in the game pending main/reflection backend qualification.
 */
export class FarBergIndexCompaction {
  readonly geometry: BufferGeometry;
  private readonly spans: readonly Span[];
  private readonly original: Uint16Array | Uint32Array;
  private readonly active: Uint16Array | Uint32Array;
  private readonly index: BufferAttribute;
  private current: number[] = [];
  private next: number[] = [];
  private disposed = false;

  /** Counts candidate draws/triangles and requested index bytes, not actual GPU traffic. */
  readonly work = { visible: 0, draws: 0, triangles: 0, requestedBytes: 0 };

  constructor(source: readonly BufferGeometry[]) {
    if (!source.length) throw new RangeError('Expected at least one distant iceberg');
    let first = 0;
    this.spans = source.map(g => {
      if (!g.index || !g.index.count || g.index.count % 3 || g.groups.length ||
          g.drawRange.start !== 0 || g.drawRange.count < g.index.count) {
        throw new Error('Expected complete indexed iceberg geometry');
      }
      if (!g.boundingSphere) g.computeBoundingSphere();
      const end = first + g.index.count, span = { first, end, sphere: g.boundingSphere!.clone() };
      first = end;
      return span;
    });
    const merged = mergeGeometries([...source], false);
    if (!merged) throw new Error('Incompatible distant iceberg geometry');
    this.geometry = merged;
    const array = merged.index!.array;
    // Keep the index width selected by Three for the remapped vertex indices.
    this.original = array instanceof Uint32Array ? new Uint32Array(array) : new Uint16Array(array);
    this.active = this.original.slice();
    this.index = new BufferAttribute(this.active, 1).setUsage(DynamicDrawUsage);
    merged.setIndex(this.index);
    merged.setDrawRange(0, 0);
  }

  update(frustum: Frustum) {
    if (this.disposed) throw new Error('Distant iceberg compactor is disposed');
    const { work, spans } = this;
    this.next.length = 0;
    let count = 0;
    for (let i = 0; i < spans.length; i++) {
      const span = spans[i]!;
      if (!frustum.intersectsSphere(span.sphere)) continue;
      this.next.push(i);
      count += span.end - span.first;
    }
    work.visible = this.next.length;
    work.draws = Number(count > 0);
    work.triangles = count / 3;
    work.requestedBytes = 0;
    this.geometry.setDrawRange(0, count);
    if (this.next.length === this.current.length && this.next.every((i, j) => i === this.current[j])) return work;
    [this.current, this.next] = [this.next, this.current];
    if (!count) return work;
    let offset = 0;
    for (const i of this.current) {
      const { first, end } = spans[i]!;
      this.active.set(this.original.subarray(first, end), offset);
      offset += end - first;
    }
    // Full live prefix supersedes pending ranges even after skipped frames.
    this.index.clearUpdateRanges();
    this.index.addUpdateRange(0, count);
    this.index.needsUpdate = true;
    work.requestedBytes = count * this.active.BYTES_PER_ELEMENT;
    return work;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.geometry.dispose();
  }
}
