import { makeSea } from '../../../../arctic-engine/sim/sea.ts';
import { cornered, makeCourse, type Mover, type Plan } from './track.ts';

/** The icebreaker: metres from its middle to bow and stern, and half its width. It is under way for the first minute and a half. */
export const SHIP = { part: 0.139, long: 52, wide: 10.5, high: 40, pace: 0.45, travel: 38 } as const;
const ship = (long: number, side: number, half: number, radius: number, quiet: boolean): Mover => ({ kind: quiet ? 'hull' : 'icebreaker', part: SHIP.part + long / 850.3, side, half, radius, high: SHIP.high, pace: SHIP.pace, travel: SHIP.travel, quiet, ...(quiet ? {} : { wash: { stern: SHIP.long, high: 0.62, long: 15, wide: 7.5, fades: 34, runs: 1.3 } }) });
/** A floe that drifts across the channel and back: place on the lap, middle of its way, how far it swings, its radius, seconds for the way there and back, and where it begins. */
const floe = (part: number, side: number, across: number, radius: number, seconds: number, phase: number): Mover => ({ kind: 'floe', part, side, half: 0, radius, high: 0.55, across, along: 1.2, seconds, phase });

/** Dusk. A long lead with an icebreaker under way in it, and back through a narrow, winding passage full of ice that drifts and ramps to jump over it. */
export const PLAN: Plan = {
  id: 'passage', name: 'Icebreaker Passage', lane: 11.5, shore: 15, opens: true, calves: false,
  // What the pack lets through of the sea outside: long and low. The steep waves are those behind the ship.
  sea: makeSea([{ long: 31, high: 0.3, way: 2.7 }, { long: 21, high: 0.2, way: 1.6 }, { long: 44, high: 0.24, way: 3.5 }]), sheltered: true,
  line: cornered([[-152, -86, 30], [152, -86, 36], [144, -14, 30], [70, -14, 32], [76, 74, 32], [4, 92, 34], [-20, 10, 30], [-90, 62, 34], [-152, 24, 30]], 22),
  // Two pairs that together make the lead wide where the ship sails; the others narrow the way back.
  headlands: [
    [0.115, 1, -10.5, 62], [0.188, 1, -10.5, 62], [0.115, -1, -10.5, 62], [0.188, -1, -10.5, 62],
    [0.335, -1, 3, 16], [0.45, -1, 3, 14], [0.55, -1, 3, 16], [0.645, 1, 3, 14], [0.72, 1, 2.5, 14], [0.8, -1, 3, 15], [0.9, 1, 3, 16],
  ],
  growlers: [[0.35, 9.8, 1.2], [0.51, 10, 1.1], [0.676, -9.8, 1.2], [0.752, 9.8, 1.3], [0.85, 10, 1.1]],
  movers: [
    ship(0, 0, SHIP.long - SHIP.wide, SHIP.wide, false), ship(-SHIP.long + 3, 6.2, 0, 3, true), ship(-SHIP.long + 3, -6.2, 0, 3, true),
    floe(0.335, 0, 5, 2.3, 17, 0), floe(0.391, 1, 6, 2.6, 19, 0.4), floe(0.481, -1, 5.5, 2.4, 16, 0.7), floe(0.555, 1, 6, 2.2, 18, 0.2),
    floe(0.627, -1, 5, 2.6, 20, 0.55), floe(0.7155, 0, 6, 2.4, 15, 0.1), floe(0.801, 1, 5.5, 2.5, 18, 0.85), floe(0.887, -1, 6, 2.6, 17, 0.35),
  ],
  // Beside the ship one jumps along its side; on the way back most ramps lead over the ice that drifts behind them.
  ramps: [[0.105, 17.5], [0.15, -17.5], [0.285, 3], [0.376, 0], [0.466, -2], [0.54, 3], [0.612, -2], [0.7, -1], [0.786, 1], [0.872, -1], [0.936, 3]],
  fish: [0.03, 0.262, 0.312, 0.355, 0.42, 0.51, 0.587, 0.665, 0.745, 0.83, 0.912, 0.965], apart: 3.8,
};
export const PASSAGE = makeCourse(PLAN);
