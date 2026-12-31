/** Steps up through the curtains, per graphics level. */
export const AURORA_STEPS = { low: 8, medium: 18, high: 30 } as const;
/** Brightness of the light that the curtains throw on the ice: it swells and fades over many seconds and never flashes. */
export const auroraGlow = (time: number) => 0.8 + 0.13 * Math.sin(time * 0.11) + 0.07 * Math.sin(time * 0.17 + 1.3);
