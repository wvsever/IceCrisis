/** Configuration-based color storage estimate, not allocated or resident GPU memory.
 * Applies only to the owner's single RGBA16F 2D color target. */
export function estimateHdrColor(width: number, height: number, samples: number, mipmaps: boolean) {
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) || ![0, 1, 4].includes(samples))
    return null;
  const baseColorBytes = width * height * 8;
  let mipColorBytes = 0;
  if (mipmaps) {
    let w = width, h = height;
    while (w > 1 || h > 1) {
      w = Math.max(1, Math.floor(w / 2)); h = Math.max(1, Math.floor(h / 2));
      mipColorBytes += w * h * 8;
    }
  }
  // Multisampled color attachment plus the single-sample resolved texture.
  const multisampleColorBytes = samples > 1 ? baseColorBytes * samples : 0;
  const totalColorBytes = baseColorBytes + mipColorBytes + multisampleColorBytes;
  return Number.isSafeInteger(totalColorBytes) ?
    { baseColorBytes, mipColorBytes, multisampleColorBytes, totalColorBytes } : null;
}

type Estimate = NonNullable<ReturnType<typeof estimateHdrColor>>;

/** One target owner's logical configuration history, never a second allocator. */
export class HdrTargetAccounting {
  private dimensions: readonly [number, number] | null = null;
  private estimate: Estimate | null = null;
  private changes = 0;
  private peakColorBytes = 0;
  private disposed = false;

  constructor(private readonly samples: number, private readonly mipmaps: boolean) {}

  configured(width: number, height: number) {
    if (this.disposed || (this.dimensions?.[0] === width && this.dimensions?.[1] === height)) return;
    this.dimensions = [width, height];
    this.estimate = estimateHdrColor(width, height, this.samples, this.mipmaps);
    this.changes++;
    if (this.estimate) this.peakColorBytes = Math.max(this.peakColorBytes, this.estimate.totalColorBytes);
  }
  release() {
    this.disposed = true;
    this.dimensions = null;
    this.estimate = null;
  }
  report() {
    return { kind: 'configured-rgba16f-color-estimate' as const, dimensions: this.dimensions,
      samples: this.samples, mipmaps: this.mipmaps, current: this.estimate,
      peakColorBytes: this.peakColorBytes, configurations: this.changes, disposed: this.disposed,
      depthBytes: null, actualResidentBytes: null };
  }
}

export type HdrTargetReport = ReturnType<HdrTargetAccounting['report']>;
