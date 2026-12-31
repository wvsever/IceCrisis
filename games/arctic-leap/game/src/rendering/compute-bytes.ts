import type { QualityName } from './quality';

/** Storage that everything the game computes on the graphics card may use together, in bytes. Reserved per session, not measured. */
export const COMPUTE_BYTES = 32 * 1024 * 1024;
/** Texels along the side of the map of prints of one floe. */
export const TRACK_SIZE: Record<QualityName, number> = { low: 256, medium: 512, high: 512 };
