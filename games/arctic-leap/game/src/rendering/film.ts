/** The contrast curve's maximum is 1.2; roll its upper 0.4 into [0.8, 1].
 * These are normalized display-referred values after AgX, not scene radiance. */
export const FILM_SHOULDER = { knee: 0.8, peak: 1.2, width: 0.4, divisor: 0.8 } as const;

/** CPU reference for the peak-preserving highlight shoulder. Input is the
 * nonnegative RGB after the existing contrast curve, not raw HDR radiance. */
export function filmHighlightShoulder(rgb: readonly [number, number, number]): [number, number, number] {
  const peak = Math.max(...rgb);
  const t = Math.min(FILM_SHOULDER.width, Math.max(0, peak - FILM_SHOULDER.knee));
  const reduction = Math.max(0, peak - FILM_SHOULDER.peak) + t * t / FILM_SHOULDER.divisor;
  const scale = 1 - reduction / Math.max(peak, FILM_SHOULDER.knee);
  return [rgb[0] * scale, rgb[1] * scale, rgb[2] * scale];
}

/** Share of the distance that counts for the air in front of the far icebergs. */
export const BERG_AIR = 0.7;
