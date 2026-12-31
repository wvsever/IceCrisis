import { NOISE, slopeOf } from '../../../../arctic-engine/tsl/noise.ts';

/**
 * The slopes of the noise, with which water, spray, smoke and the edge of the ice are drawn here, as if they were the noise itself. The boats and the breath
 * of the bears use `NOISE`. This is how the game has always looked: opening a world used to write the slopes over the shared picture.
 */
export const SLOPES = slopeOf(NOISE);
