/** One persistent optional timestamp slot per compute session. Never block a
 * frame, never allocate per sample, never treat CPU or fence timing as GPU time. */
export class ComputePassTiming {
  private busy = false;
  private live = true;
  private samples = 0;
  private skipped = 0;
  private discarded = 0;
  private last: { label: string; milliseconds: number } | null = null;
  constructor(private readonly queries: GPUQuerySet, private readonly resolve: GPUBuffer,
    private readonly read: GPUBuffer) {}

  begin(): GPUComputePassTimestampWrites | undefined {
    if (!this.live || this.busy) { this.skipped++; return undefined; }
    this.busy = true;
    return { querySet: this.queries, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
  }
  encode(encoder: GPUCommandEncoder) {
    encoder.resolveQuerySet(this.queries, 0, 2, this.resolve, 0);
    encoder.copyBufferToBuffer(this.resolve, 0, this.read, 0, 16);
  }
  cancel() { if (this.busy) { this.busy = false; this.discarded++; } }
  async collect(label: string): Promise<void> {
    try {
      await this.read.mapAsync(GPUMapMode.READ);
      try {
        if (!this.live) return;
        const values = new BigUint64Array(this.read.getMappedRange());
        const start = values[0]!, end = values[1]!;
        if (end < start) { this.discarded++; return; }
        const ms = Number(end - start) / 1e6;
        if (!Number.isFinite(ms)) { this.discarded++; return; }
        // Zero is valid at browser timestamp quantization resolution.
        this.samples++;
        this.last = { label, milliseconds: ms };
      } finally { if (this.live) this.read.unmap(); }
    } catch { if (this.live) this.discarded++; }
    finally { this.busy = false; }
  }
  report() {
    return { status: this.live ? this.samples ? 'available' : 'awaiting-samples' : 'closed',
      pending: Number(this.busy), samples: this.samples, skipped: this.skipped,
      discarded: this.discarded, last: this.last };
  }
  dispose() {
    if (!this.live) return;
    this.live = false;
    this.cancel();
    this.queries.destroy();
    // Buffers are owned and destroyed by NativeCompute, including pending maps.
  }
}
