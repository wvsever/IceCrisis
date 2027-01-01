/** Portable subset of baseline WebGPU write-only storage formats. No optional
 * format feature, compressed/depth format, mip chain, array or MSAA allocation. */
const bytesPerTexel = {
  r32uint: 4, r32sint: 4, r32float: 4, rgba8unorm: 4, rgba8uint: 4, rgba8sint: 4,
  rgba8snorm: 4, rgba16uint: 8, rgba16sint: 8, rgba16float: 8,
  rgba32uint: 16, rgba32sint: 16, rgba32float: 16,
} as const;

export type StorageTextureFormat = keyof typeof bytesPerTexel;
export interface StorageTexture2D {
  readonly width: number;
  readonly height: number;
  readonly format: StorageTextureFormat;
  readonly usage: GPUTextureUsageFlags;
}

/** Logical texel bytes only: excludes driver tiling, padding and residency.
 * Reject unsupported requests before allocating or reserving any memory. */
export function storageTextureBytes(spec: StorageTexture2D, maxDimension: number): number {
  const { width, height, format, usage } = spec;
  if (!Number.isSafeInteger(maxDimension) || maxDimension < 1 ||
      ![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= maxDimension))
    throw new RangeError('Storage texture exceeds admitted 2D dimensions');
  if (!Object.hasOwn(bytesPerTexel, format)) throw new RangeError('Unsupported storage texture format');
  // Storage-only or sampled/copy use. Render attachment capabilities are
  // intentionally separate (some storage formats are not renderable).
  const allowed = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING |
    GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST;
  if (!Number.isSafeInteger(usage) || usage < 1 || usage > allowed ||
      (usage & ~allowed) !== 0 || (usage & GPUTextureUsage.STORAGE_BINDING) === 0)
    throw new RangeError('Invalid storage texture usage');
  const bytes = width * height * bytesPerTexel[format];
  if (!Number.isSafeInteger(bytes)) throw new RangeError('Storage texture byte size overflow');
  return bytes;
}
