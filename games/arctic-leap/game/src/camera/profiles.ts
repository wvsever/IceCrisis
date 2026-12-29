/** Presentation preferences, independent of graphics quality and simulation. */
export type CameraProfile = 'auto' | 'steady' | 'wide';

export function isCameraProfile(value: unknown): value is CameraProfile {
  return value === 'auto' || value === 'steady' || value === 'wide';
}
