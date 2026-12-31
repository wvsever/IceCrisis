/** The time of the waves of an open sea, for everything that follows them. */
import { shared } from '../../../../arctic-engine/tsl/uniforms.ts';
import { trainsAt } from '../../../../arctic-engine/water/wave-trains.ts';
import type { Sea } from '../../../../arctic-engine/sim/sea.ts';

/** Time of the race in seconds, as the rules count it. */
export const SEA_TIME = shared(0);
/** The waves on the graphics card, the same as `seaAt` in the rules. */
export const oceanOf = (sea: Sea) => trainsAt(sea, SEA_TIME);
