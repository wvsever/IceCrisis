/** Reviewer-selected interior patches from the approved baseline at 640x360.
 * Not a segmentation mask or anatomical detector. Reinspect after model/camera changes. */
export const REVIEW_PATCHES = [
  { name: 'cheek', x: 245, y: 133, width: 30, height: 10 },
  { name: 'flank', x: 310, y: 145, width: 48, height: 30 },
] as const;
export const REVIEW_ABLATIONS = ['no-direct', 'no-sky', 'direct-only', 'sky-only', 'bounce-only'] as const;
export type ReviewVariant = typeof REVIEW_ABLATIONS[number] | 'dry' | 'wet' | 'no-bounce' | 'hidden';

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
