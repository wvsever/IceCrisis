/** Lamps to try out, until the ship and the camp bring their own (passage-plan.ts). */
import { PASSAGE } from '../sim/passage.ts';
import type { Lamp } from './lamps.ts';

const pointAt = (part: number, side: number, y: number): Lamp['at'] => { const p = PASSAGE.pointAt(part * PASSAGE.LENGTH, side); return [p.x, y, p.z]; };
const SODIUM = 0xffa04a, WHITE = 0xfff0dc, COLD = 0xd4e6ff;
/** On the ice: poles along both banks, and a floodlight at the start. */
export const STANDING: Lamp[] = [0.02, 0.24, 0.31, 0.4, 0.47, 0.56, 0.64, 0.74, 0.83, 0.93].map((part, n) => ({ at: pointAt(part, n % 2 ? 19 : -19, 5.2), colour: n % 3 === 1 ? WHITE : SODIUM, strength: 95, reach: 42 }));
/** On the ship: x to port, y up, z to the bow. */
export const ABOARD: Lamp[] = [
  // Two searchlights over the bow that sweep the ice ahead.
  { at: [4.5, 19, 30], colour: COLD, strength: 9000, reach: 150, aim: [0.16, -0.17, 1], cone: 0.085, beam: 1.7, sweep: [0.24, 17, 0.1], halo: 5 },
  { at: [-4.5, 19, 30], colour: COLD, strength: 9000, reach: 150, aim: [-0.16, -0.17, 1], cone: 0.085, beam: 1.7, sweep: [0.24, 23, 0.6], halo: 5 },
  // Floodlights down on the ice along both sides, and over the wash.
  ...[-34, -14, 8, 30].flatMap((z) => [1, -1].map((k): Lamp => ({ at: [k * 9.5, 11, z], colour: WHITE, strength: 280, reach: 46, aim: [k * 0.9, -1, 0], cone: 0.95 }))),
  ...[1, -1].map((k): Lamp => ({ at: [k * 6, 13, -44], colour: SODIUM, strength: 520, reach: 60, aim: [k * 0.12, -0.75, -1], cone: 0.75, beam: 0.05 })),
  // Port red, starboard green, white at the stern and on the mast.
  { at: [10.2, 14, 14], colour: 0xff2414, strength: 45, reach: 26, halo: 1.8 }, { at: [-10.2, 14, 14], colour: 0x18ff62, strength: 45, reach: 26, halo: 1.8 },
  { at: [0, 9, -51], colour: 0xffffff, strength: 40, reach: 22 }, { at: [0, 38, 4], colour: 0xffffff, strength: 60, reach: 20, halo: 2.4, faint: true }, { at: [0, 31, 22], colour: 0xffffff, strength: 60, reach: 20, halo: 2.4, faint: true },
  // Cabin light from the windows of the bridge.
  ...[-6, -3, 0, 3, 6].map((x): Lamp => ({ at: [x, 24, 14.5], colour: 0xffc27a, strength: 20, reach: 14, halo: 1, faint: true })),
];
