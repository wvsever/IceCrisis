import { isDeepStrictEqual } from 'node:util';

// A case name is not proof that its photographic inputs are unchanged.
export function compareInputs(review, earlier, picture, old) {
  if (!old) return 'no-baseline';
  if (review.scene !== earlier.scene || review.size !== earlier.size) return 'incompatible-scene-or-size';
  if (picture.renderer === 'cycles') {
    if (review.samples !== earlier.samples) return 'incompatible-samples';
    // Older reviews always used preview, seed 1 and automatic CPU threads.
    const settings = r => ({ waterScattering: 0, ...(r.cyclesSettings ?? { quality: 'preview', samples: r.samples, seed: 1, threads: 0 }) });
    if (!isDeepStrictEqual(settings(review), settings(earlier))) return 'incompatible-cycles-settings';
  }
  if (!picture.camera || !old.camera || !picture.lighting || !old.lighting) return 'unverified-inputs';
  if (!isDeepStrictEqual(picture.camera, old.camera)) return 'incompatible-camera';
  if (!isDeepStrictEqual(picture.lighting, old.lighting)) return 'changed-lighting-inputs';
  return 'matched-inputs';
}

// Legacy comparisons remain available, but are explicitly unverified.
export const mayComparePixels = status => ['matched-inputs', 'changed-lighting-inputs', 'unverified-inputs'].includes(status);
