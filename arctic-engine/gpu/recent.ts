export interface Spread { p50: number; p95: number; p99: number; samples: number }

/** The last measurements in a fixed amount of memory. */
export class Recent {
  private readonly values: Float64Array;
  private next = 0;
  private filled = 0;
  constructor(size: number) { this.values = new Float64Array(size); }

  add(value: number) {
    this.values[this.next] = value;
    this.next = (this.next + 1) % this.values.length;
    this.filled = Math.min(this.filled + 1, this.values.length);
  }

  /** The values that half, 95% and 99% of the measurements do not exceed. */
  spread(): Spread {
    const sorted = this.values.slice(0, this.filled).sort(), at = (share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
    return { p50: at(0.5), p95: at(0.95), p99: at(0.99), samples: sorted.length };
  }
}
