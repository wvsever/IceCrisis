import type { SnowLand } from '../../../../../arctic-engine/land/snow-land.ts';
import type { SnowCourse } from '../../sim/snow-course.ts';
import { WIND } from './wind.ts';

/** A course over snow as the engine draws it. */
export const landOf = ({ snow, LANE, bank, pointAt }: SnowCourse): SnowLand => ({
  ground: snow, lane: LANE, pass: 4.25, wind: WIND, ice: snow.ice,
  lay(x, z) { const { s, side, far } = snow.onLap(x, z), { tx, tz } = pointAt(s); return { side, beyond: far - bank(s, side < 0 ? -1 : 1).edge, tx, tz }; },
});
