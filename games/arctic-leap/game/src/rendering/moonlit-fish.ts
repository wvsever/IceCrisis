/** How far from its middle a floe is still surely snow, and where it has surely ended, in metres. */
export const SNOW: readonly [inside: number, outside: number] = [2.0, 2.6];
/** Height of the snow above the water. */
export const SNOW_HEIGHT = 0.25;
/** Share of its light that a fish keeps in front of snow, where it shows as a dark shape. */
export const SILHOUETTE = 0.38;
/** Colour of the light that wet scales throw back. */
export const SCALES = [0.78, 0.95, 1.0] as const;

/** Metres below which a fish gets no darker. */
export const FISH_LIGHT_DEPTH_LIMIT = 3;
