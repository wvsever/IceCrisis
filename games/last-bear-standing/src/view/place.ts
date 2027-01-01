import type { LandscapeOptions } from '../../../../arctic-engine/land/landscape.ts';

/** Where the match lies in the landscape of a development build: open water 400 m from the front of the glacier. */
export const PLACE: Required<Pick<LandscapeOptions, 'at' | 'eyes' | 'keep'>> & { far: true } = { at: [-470, -6620], eyes: [[0, 3, 0], [-40, 3, -40], [40, 3, -40]], far: true, keep: (kind, x, z, r) => Math.hypot(x, z) - r > (kind === 'iceberg' ? 130 : 95) };
