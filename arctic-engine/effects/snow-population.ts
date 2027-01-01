/** Bounded population controls for analytical GPU snowfall. Counts are not GPU readbacks. */
export interface SnowCapacity { falls: number; grains: number; streams: number }
export function validateSnowCapacity(...counts: number[]) {
  if (counts.some(n => !Number.isSafeInteger(n) || n < 1 || n > 0x7fffffff))
    throw new RangeError('Invalid snowfall capacity');
}
const unit = (value: number) => Math.min(1, Math.max(0, value));

export function snowPopulation(now: number, quality: number, most: SnowCapacity) {
  if (!Number.isFinite(now) || !Number.isFinite(quality)) throw new RangeError('Invalid snowfall inputs');
  const storm = unit(now), q = unit(quality);
  const rise = unit((storm - 0.04) / 0.96), low = Math.min(1, storm * 2.2 + 0.12);
  return { storm, falls: q === 0 ? 0 : Math.max(1, Math.round(most.falls * q * (0.015 + rise ** 1.15 * 0.985))),
    grains: Math.round(most.grains * q * low), streams: Math.round(most.streams * q * low),
    glitter: q > 0 && storm < 0.32 };
}
