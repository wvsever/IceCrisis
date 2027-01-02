/**
 * Gravel: what a wheel holds on it, and where it lies loose. The cars that went before have swept two lines bare and firm; between them, at the edges and on the outside of the bends lies what they threw there.
 * The picture of the road, the dust and the sound ask the same numbers, so loose stones are seen where they let go. Pure. The numbers of the surfaces are guesses between packed snow and loose snow: nobody measured them.
 */
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import type { Surface } from '../../../../arctic-engine/sim/car.ts';

/** Hard gravel in the lines of the wheels, and a layer of loose stones, that roll away under a tyre: it holds less, needs more slip for the most of it, and slides on without letting go any further. */
export const FIRM: Surface = { grip: 0.72, peak: 0.15, sliding: 0.93, drag: 0.018, plough: 0.0003 };
export const STONES: Surface = { grip: 0.54, peak: 0.28, sliding: 1, drag: 0.05, plough: 0.003 };
/** Heath beside the road: moss, heather and stones; and old wet snow that lies there in patches. */
export const HEATH: Surface = { grip: 0.52, peak: 0.24, sliding: 0.95, drag: 0.11, plough: 0.008 };
export const OLD_SNOW: Surface = { grip: 0.4, peak: 0.26, sliding: 0.94, drag: 0.16, plough: 0.012 };
/** Half the width of the gravel, and metres from the middle of the road to where the land begins. The register of the roads has 4.3 m for the whole width; a car at speed gets somewhat more. */
export const HALF = 2.9, SHOULDER = 3.6;
/** Metres from the middle of the line to each wheel, and how wide a wheel sweeps. */
const TRACK = 0.8, SWEPT = 0.36;

/** How loose the gravel lies, 0 to 1: `s` metres along the road, `side` metres to the right of its middle, `bend` how sharply it bends to the right there. */
export function looseAt(s: number, side: number, bend: number): number {
  // Cars cut the bends, so the line lies to the inside, and the stones go to the outside.
  const line = Math.max(-0.75, Math.min(0.75, bend * 45)) + (rolling(s * 0.021, 5, 81) - 0.5) * 0.5, off = side - line;
  const swept = Math.max(Math.exp(-(((off - TRACK) / SWEPT) ** 2)), Math.exp(-(((off + TRACK) / SWEPT) ** 2)));
  // Here and there new gravel was laid, or the rain has washed it together: then the lines are loose as well.
  const fresh = smooth(0.58, 0.72, rolling(s * 0.017 + 3, side * 0.05 + 9, 82));
  return Math.min(1, (1 - 0.95 * swept * (1 - 0.8 * fresh)) * (0.45 + 0.55 * smooth(0.3, 1.5, Math.abs(Math.abs(off) - TRACK)) + 0.3 * fresh));
}
