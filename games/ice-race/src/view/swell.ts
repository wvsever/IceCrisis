/** The waves of falling ice and of a ship on the graphics card, with the numbers of the rules: the same as `swell` in src/sim/calving.ts. */
import { LASTS, WAVE } from '../sim/calving.ts';
import { RISE } from '../sim/wake.ts';
import type { Lift } from '../../../../arctic-engine/ice/ice.ts';
import { makeSwell } from '../../../../arctic-engine/water/swell.ts';

export { MOST } from '../../../../arctic-engine/water/swell.ts';
export const { FALLS, falls, setWake, swell } = makeSwell({ ...WAVE, lasts: LASTS }, RISE);
/** For loose ice that floats on them. */
export const lift = swell as unknown as Lift;
