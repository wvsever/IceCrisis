import type { QualityName } from './quality';

/** Review-only, not a hardware performance budget or measured physical coefficients.
 * Native review starts at full resolution to avoid unqualified half-res upsampling.
 * No GTAO is admitted for low quality, legacy WebGL2 or anatomical isolation. */
export function gtaoReviewPolicy(quality: QualityName, actualBackend: 'webgpu' | 'webgl2', isolated: boolean) {
  if (actualBackend !== 'webgpu' || isolated || quality === 'low') return null;
  return { radius: 0.25, thickness: 0.12, strength: 0.55,
    samples: quality === 'high' ? 32 : 16, resolutionScale: 1, temporal: false } as const;
}

/** Explicit DEV comparison switch; never silently changes existing captures. */
export function gtaoGameplayPolicy(enabled: boolean, quality: QualityName, actualBackend: 'webgpu' | 'webgl2', isolated: boolean) {
  return enabled ? gtaoReviewPolicy(quality, actualBackend, isolated) : null;
}
