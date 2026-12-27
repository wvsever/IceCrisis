import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, PlaneGeometry } from 'three';

/**
 * A fixed number of quads. Every quad is described once, when it appears; the graphics card works out the rest from the time.
 * When the pool is full, the oldest quad makes way.
 */
export class Pool {
  readonly geometry = new InstancedBufferGeometry();
  private readonly rows: InstancedBufferAttribute[];
  private next = 0;
  private until = -Infinity;

  /** `names` are attributes of four numbers. The fourth number of the first is the time of birth, that of the second the length of life. */
  constructor(readonly capacity: number, names: readonly string[]) {
    const quad = new PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.index).setAttribute('position', quad.getAttribute('position')).setAttribute('uv', quad.getAttribute('uv'));
    this.rows = names.map((name) => {
      const row = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
      row.setUsage(DynamicDrawUsage);
      this.geometry.setAttribute(name, row);
      return row;
    });
    this.geometry.instanceCount = capacity;
    this.clear();
  }

  /** Claims a quad and returns its number, to be filled in with `set`. */
  add(birth: number, life: number): number {
    const slot = this.next;
    this.next = (slot + 1) % this.capacity;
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
    this.next = 0;
    this.until = -Infinity;
    // A life of zero is never drawn.
    for (const row of this.rows) { row.array.fill(0); row.needsUpdate = true; }
  }
}
