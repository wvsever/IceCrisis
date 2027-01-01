import { timestampMilliseconds } from './compute-profile.ts';
import { Recent } from '../recent.ts';

const MAX_LABELS = 32, WINDOW = 120;
class PassSamples {
  private readonly recent = new Recent(WINDOW);
  private samples = 0;
  private quantizedZero = 0;
  add(ms: number) {
    this.samples++;
    if (ms === 0) this.quantizedZero++;
    this.recent.add(ms);
  }
  report() { return { samples: this.samples, quantizedZero: this.quantizedZero, elapsed: this.recent.spread() }; }
}

/** One persistent optional timestamp slot per compute session. Never block a
 * frame, never allocate per sample, never treat CPU or fence timing as GPU time. */
export class ComputePassTiming {
  private busy = false;
  private collecting = false;
  private live = true;
  private samples = 0;
  private skipped = 0;
  private discarded = 0;
  private last: { label: string; milliseconds: number } | null = null;
  private readonly passes = new Map<string, PassSamples>();
  private readonly overflow = new PassSamples();
  private record(label: string, ms: number) {
    let pass = this.passes.get(label);
    if (!pass) {
      if (label.length > 128 || this.passes.size >= MAX_LABELS) pass = this.overflow;
      else { pass = new PassSamples(); this.passes.set(label, pass); }
    }
    pass.add(ms);
  }
  private readonly queries: GPUQuerySet;
  private readonly resolve: GPUBuffer;
  private readonly read: GPUBuffer;
  constructor(queries: GPUQuerySet, resolve: GPUBuffer, read: GPUBuffer) { this.queries = queries; this.resolve = resolve; this.read = read; }

  begin(): GPUComputePassTimestampWrites | undefined {
    if (!this.live || this.busy) { this.skipped++; return undefined; }
    this.busy = true;
    return { querySet: this.queries, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 };
  }
  encode(encoder: GPUCommandEncoder) {
    if (!this.live || !this.busy || this.collecting) throw new Error('No reserved compute timestamp slot');
    encoder.resolveQuerySet(this.queries, 0, 2, this.resolve, 0);
    encoder.copyBufferToBuffer(this.resolve, 0, this.read, 0, 16);
  }
  cancel() {
    // A submitted map owns the slot until it settles. Only terminal disposal
    // (which destroys the owning buffers) may close an outstanding collection.
    if (this.live && this.collecting) throw new Error('Compute timestamp collection pending');
    if (this.busy) { this.busy = false; this.discarded++; }
  }
  async collect(label: string): Promise<void> {
    if (!this.live || !this.busy || this.collecting) throw new Error('No reserved compute timestamp slot');
    this.collecting = true;
    try {
      await this.read.mapAsync(GPUMapMode.READ);
      try {
        if (!this.live) return;
        const values = new BigUint64Array(this.read.getMappedRange());
        const ms = timestampMilliseconds(values[0]!, values[1]!, 'allow-quantized');
        if (ms === null) { this.discarded++; return; }
        // Zero is valid at browser timestamp quantization resolution.
        this.samples++;
        this.last = { label, milliseconds: ms };
        this.record(label, ms);
      } finally { if (this.live) this.read.unmap(); }
    } catch { if (this.live) this.discarded++; }
    finally { this.collecting = false; this.busy = false; }
  }
  report() {
    return { status: this.live ? this.samples ? 'available' : 'awaiting-samples' : 'closed',
      pending: Number(this.busy), samples: this.samples, skipped: this.skipped,
      discarded: this.discarded, last: this.last && { ...this.last },
      // Accepted samples only. Skips/discards remain session-wide because the
      // reserved slot may be cancelled before collection has a pass label.
      perPass: [...this.passes].map(([label, pass]) => ({ label, ...pass.report() })),
      overflow: this.overflow.report() };
  }
  dispose() {
    if (!this.live) return;
    this.live = false;
    this.cancel();
    this.queries.destroy();
    // Buffers are owned and destroyed by NativeCompute, including pending maps.
  }
}
