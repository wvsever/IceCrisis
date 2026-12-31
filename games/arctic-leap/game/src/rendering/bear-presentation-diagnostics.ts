/** Reviewer-selected interior patches from the approved baseline at 640x360.
 * Not a segmentation mask or anatomical detector. Reinspect after model/camera changes. */
export const REVIEW_PATCHES = [
  { name: 'cheek', x: 245, y: 133, width: 30, height: 10 },
  { name: 'flank', x: 310, y: 145, width: 48, height: 30 },
] as const;
export const REVIEW_ABLATIONS = ['no-direct', 'no-sky', 'direct-only', 'sky-only', 'bounce-only'] as const;
export const REVIEW_SNOW_VARIANTS = ['snow-rich', 'snow-rich-wet'] as const;
export type ReviewVariant = typeof REVIEW_ABLATIONS[number] | typeof REVIEW_SNOW_VARIANTS[number] | 'dry' | 'wet' | 'no-bounce' | 'hidden' | 'gameplay-exposure';

/** The baseline snowLight estimate assumes 50% effective visible snow.
 * The review candidate assumes 75%; this is not measured floe coverage. */
export function reviewSnowCoverage(variant: ReviewVariant): number {
  return variant === 'snow-rich' || variant === 'snow-rich-wet' ? 0.75 : 0.5;
}
export function reviewWetCoat(variant: ReviewVariant): boolean {
  return variant === 'wet' || variant === 'snow-rich-wet';
}

/** Three's node WebGL2 readback is bottom-up; native WebGPU is top-down.
 * Normalize to the top-left display coordinate system before patch sampling. */
export function normalizeReviewReadback(bytes: Uint8Array | Uint8ClampedArray, width: number, height: number, backend: string): Uint8ClampedArray {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
      bytes.length !== width * height * 4) throw Error('Invalid PB-10 readback dimensions');
  if (backend !== 'webgpu' && backend !== 'webgl2') throw Error('Unknown PB-10 readback backend');
  const pixels = new Uint8ClampedArray(bytes.length), stride = width * 4;
  for (let y = 0; y < height; y++) {
    const source = (backend === 'webgl2' ? height - 1 - y : y) * stride;
    pixels.set(bytes.subarray(source, source + stride), y * stride);
  }
  return pixels;
}

/** Neutral hidden stage: upper border is the dark background, lower border is
 * the illuminated snow plane. This is a stage orientation witness, not a bear metric. */
export function reviewOrientationProbe(pixels: Uint8ClampedArray, width: number, height: number) {
  const x = Math.floor(width / 2);
  const rgb = (y: number) => Array.from(pixels.subarray((y*width+x)*4,(y*width+x)*4+3));
  return { top: rgb(0), bottom: rgb(height-1) };
}

export function reviewComponents(variant: ReviewVariant) {
  return {
    direct: !['no-direct', 'sky-only', 'bounce-only'].includes(variant),
    sky: !['no-sky', 'direct-only', 'bounce-only'].includes(variant),
    bounce: !['no-bounce', 'direct-only', 'sky-only'].includes(variant),
  };
}

/** Encoded display RGB/luma code, not scene-linear radiance. Channel endpoints
 * do not establish HDR clipping. No artistic threshold is imposed. */
export function reviewPatchStatistics(pixels: Uint8Array | Uint8ClampedArray, width: number, height: number) {
  if (width !== 640 || height !== 360 || pixels.length !== width * height * 4) throw Error('Unexpected PB-10 patch frame dimensions');
  return REVIEW_PATCHES.map(p => {
    let red = 0, green = 0, blue = 0, whiteEndpoint = 0, blackEndpoint = 0;
    const codes: number[] = [];
    for (let y = p.y; y < p.y + p.height; y++) for (let x = p.x; x < p.x + p.width; x++) {
      const i = (y * width + x) * 4, r = pixels[i]!, g = pixels[i+1]!, b = pixels[i+2]!;
      red += r; green += g; blue += b;
      codes.push(0.2126*r + 0.7152*g + 0.0722*b);
      if (r === 255 || g === 255 || b === 255) whiteEndpoint++;
      if (r === 0 && g === 0 && b === 0) blackEndpoint++;
    }
    const count = codes.length;
    codes.sort((a,b) => a-b);
    const quantile = (q: number) => codes[Math.floor(q*(count-1))]!;
    return { name:p.name, sampleCount:count, rgbMean:[red/count,green/count,blue/count],
      lumaMean:codes.reduce((a,b)=>a+b,0)/count, lumaP10:quantile(0.1), lumaP90:quantile(0.9),
      whiteEndpoint, blackEndpoint };
  });
}
