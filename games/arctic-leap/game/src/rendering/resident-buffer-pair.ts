import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';

/** Two persistent, equal-size buffers for cosmetic GPU-resident state.
 * Consumers prepare both directional bind groups once. The initial bytes
 * are explicit; only a successfully submitted tick advances the CPU cursor. */
export class ResidentBufferPair {
  private cursor=0;
  private tick=0;
  private initialized=false;
  private disposed=false;
  readonly buffers: readonly [GPUBuffer,GPUBuffer];

  constructor(private readonly compute:NativeCompute, private readonly id:string, readonly bytes:number,
    usage:GPUBufferUsageFlags=GPUBufferUsage.STORAGE) {
    if (!id || id.startsWith('@ar01/')) throw new Error('Invalid resident buffer pair ID');
    const flags=usage|GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST;
    const first=compute.allocate(id+':0',bytes,flags);
    try { this.buffers=[first,compute.allocate(id+':1',bytes,flags)]; }
    catch (error) { compute.release(id+':0'); throw error; }
  }
  private live() {
    this.compute.assertReady();
    if (this.disposed) throw new Error('Resident buffer pair disposed');
  }
  reset(initial:ArrayBuffer, tick=0) {
    this.live();
    if (!Number.isSafeInteger(tick)||tick<0) throw new RangeError('Invalid resident checkpoint tick');
    this.compute.initializeBuffer(this.buffers[0],initial);
    this.cursor=0; this.tick=tick; this.initialized=true;
    // The alternate buffer is undefined until the first complete overwrite.
  }
  snapshot() { return {tick:this.tick,activeIndex:this.cursor,initialized:this.initialized,disposed:this.disposed}; }
  get active():GPUBuffer {
    this.live();
    if (!this.initialized) throw new Error('Resident buffer pair not initialized');
    return this.buffers[this.cursor]!;
  }
  /** The callback must submit a complete overwrite of the next buffer using
   * the current buffer, and must not yield or change the authoritative state. */
  advance(nextTick:number, submit:(sourceIndex:number,destinationIndex:number)=>void) {
    this.live();
    if (!this.initialized||!Number.isSafeInteger(nextTick)||nextTick!==this.tick+1)
      throw new Error('Resident state requires consecutive initialized ticks');
    const next=1-this.cursor;
    submit(this.cursor,next);
    this.live();
    this.cursor=next; this.tick=nextTick;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed=true;
    if (this.compute.snapshot().phase==='ready') {
      this.compute.release(this.id+':0'); this.compute.release(this.id+':1');
    }
  }
}
