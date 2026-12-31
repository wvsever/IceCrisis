/**
 * Units and axes of everything in the engine: metres, seconds, radians, right-handed, Y up.
 * The names say what a number is; the compiler does not keep them apart.
 */
export type Metres = number;
export type Seconds = number;
export type Radians = number;
export type MetresPerSecond = number;
export type Xyz = readonly [x: number, y: number, z: number];

export const UP: Xyz = [0, 1, 0];
/** Forward in landscapes, and for a camera that is not turned. */
export const FORWARD: Xyz = [0, 0, -1];
/** Forward in files of characters. Whoever loads one turns it, so nobody else has to know. */
export const CHARACTER_FORWARD: Xyz = [0, 0, 1];
