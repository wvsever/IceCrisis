/** Where spray comes from. A boat or a splash says each frame what it throws up; it does not know the drops. */
export const DROP = 0, SHEET = 1, MIST = 2, CRUMB = 3;
/** Air that moves over the course, metres a second along x and z. */
export const WIND = [1.6, 1.1] as const;

/** One source during one frame. All lengths in metres and all speeds in metres a second. */
export interface Jet {
  kind: number; /** How many it throws in this frame; a part of one is a chance. */ count: number;
  x: number; y: number; z: number;
  /** How the source itself moves, and the share of that which the water keeps. */ mx?: number; mz?: number; carry?: number;
  /** They start along this line from the place, */ ax?: number; az?: number; /** as far as this to all sides, */ wide?: number; /** and as high as this above it. */ tall?: number;
  /** Speed to the side, and up. */ ox?: number; oz?: number; up?: number; /** Speed in a ring to all sides, in place of that to the side. */ ring?: number;
  /** Half of them go the other way, this far apart from the middle. */ apart?: number;
  /** How much the speeds differ. */ loose?: number;
  size: number; /** Seconds. */ life: number; /** Height of the water here, if it is known already; `y` counts from zero and not from this. */ floor?: number;
}
