import type { SnowLand } from '../../../../arctic-engine/land/snow-land.ts';
import { EDGE, LANE, WIND, type Stage } from '../sim/stage.ts';

/** The stage as the engine draws snowy ground. The ice goes on to the shores of the fjord and out to sea. */
export const landOf = ({ road, ground, ice, hills }: Stage, wide: boolean): SnowLand => ({
  ground, ice, lane: LANE, pass: 3.5, wind: WIND, sea: wide ? 13_000 : 2600, farPoint: hills ? 0.25 : 0.1875,
  lay(x, z) { const { side, far, tx, tz } = road.locate(x, z); return { side: side < 0 ? -far : far, beyond: far - EDGE, tx, tz }; },
});
