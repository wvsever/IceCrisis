import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, PlaneGeometry } from 'three';

/** WGSL reserves `from`; both names reference the same instanced buffer. */
export const EFFECT_ORIGIN_ATTRIBUTE = 'effectOrigin';

/**
 * A fixed number of quads. Every quad is described once, when it appears; the graphics card works out the rest from the time.
 * When the pool is full, the oldest quad makes way.
 */
export class Pool {
  readonly geometry = new InstancedBufferGeometry();
  private readonly rows: InstancedBufferAttribute[];
  private next = 0;
  private reservedNext = 0;
  private until = -Infinity;

  /** `names` are attributes of four numbers. The fourth number of the first is the time of birth, that of the second the length of life. */
  constructor(readonly capacity: number, names: readonly string[], private readonly reserved = 0) {
    if (!Number.isInteger(capacity) || !Number.isInteger(reserved) || reserved < 0 || reserved >= capacity) throw new RangeError('invalid pool partition');
    const quad = new PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.index).setAttribute('position', quad.getAttribute('position')).setAttribute('uv', quad.getAttribute('uv'));
    this.rows = names.map((name) => {
      const row = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
      row.setUsage(DynamicDrawUsage);
      this.geometry.setAttribute(name, row);
      if (name === 'from') this.geometry.setAttribute(EFFECT_ORIGIN_ATTRIBUTE, row);
      return row;
    });
    this.geometry.instanceCount = capacity;
    this.clear();
  }

  /** Claims a quad and returns its number, to be filled in with `set`. */
  add(birth: number, life: number): number {
    const slot = this.next;
    this.next = (slot + 1) % (this.capacity - this.reserved);
    return this.claim(slot, birth, life);
  }

  /** Dedicated ring within the same instanced mesh; cannot evict ordinary effects. */
  addReserved(birth: number, life: number): number {
    if (!this.reserved) throw new RangeError('pool has no reserved slots');
    const slot = this.capacity - this.reserved + this.reservedNext;
    this.reservedNext = (this.reservedNext + 1) % this.reserved;
    return this.claim(slot, birth, life);
  }

  private claim(slot: number, birth: number, life: number): number {
    this.rows[0]!.setW(slot, birth);
    this.rows[1]!.setW(slot, life);
    this.until = Math.max(this.until, birth + life);
    for (const row of this.rows) row.needsUpdate = true;
    return slot;
  }

  /** Fills the first three numbers of a row, and the fourth where it is free. */
  set(slot: number, row: number, x: number, y: number, z: number, w?: number) {
    this.rows[row]!.setXYZ(slot, x, y, z);
    if (w !== undefined) this.rows[row]!.setW(slot, w);
  }

  /** Nothing to draw when this is false. */
  busy(time: number) { return time < this.until; }

  /** Smallest contiguous draw prefix containing every currently live slot.
   * Keep physical slot indices and the reserved partition unchanged. Match
   * shader float32 time arithmetic so a rounding boundary cannot hide a quad.
   * Scan from the end and stop at the first live slot; no copying or sorting.
   */
  drawCount(time: number): number {
    if (this.until === -Infinity) return 0;
    const t = Math.fround(time), birth = this.rows[0]!, life = this.rows[1]!;
    for (let i = this.capacity - 1; i >= 0; i--) {
      const age = Math.fround(t - birth.getW(i));
      if (age >= 0 && age < life.getW(i)) return i + 1;
    }
    return 0;
  }

  alive(time: number): number {
    let count = 0;
    for (let i = 0; i < this.capacity; i++) { const age = time - this.rows[0]!.getW(i); if (age >= 0 && age < this.rows[1]!.getW(i)) count++; }
    return count;
  }

  read(slot: number, row: number): [number, number, number, number] {
    const r = this.rows[row]!;
    return [r.getX(slot), r.getY(slot), r.getZ(slot), r.getW(slot)];
  }

  clear() {
    this.next = this.reservedNext = 0;
    this.until = -Infinity;
    // A life of zero is never drawn.
    for (const row of this.rows) { row.array.fill(0); row.needsUpdate = true; }
  }
}
