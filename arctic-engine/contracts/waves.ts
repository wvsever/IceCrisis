/**
 * Waves that lift something in the rules are a pure function of time and place, in `sim/` or in the game. Server, browsers and tests get the same water from it.
 * The picture uses the same function, or adds ripples so small that nobody takes them for it.
 */
import type { Metres, Seconds } from './units.ts';

export interface Water {
  /** Height above the calm sea. */
  h: Metres;
  /** How it slopes along x and along z: metres up for each metre. */
  sx: number; sz: number;
}
/** The water at a place in the world, at a time of the rules. */
export type Waves = (time: Seconds, x: Metres, z: Metres) => Water;
