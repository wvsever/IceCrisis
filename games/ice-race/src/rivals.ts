import { speedOf, type Boat } from './sim/race.ts';

/** An engine as it is heard: how loud from 0 to 1, from which side (-1 is left, 1 is right), how fast it goes, and how much higher it sounds because it comes nearer. */
export interface Heard { loud: number; side: number; speed: number; shift: number }
/** Metres from which another engine can be heard, how close it must be to be fully on one side, and how loud all of them may be together. */
const FAR = 55, WIDE = 7, MOST = 1.5;

/** The engines of the others, heard from the boat `at` by someone who looks along `heading`. `own` makes its own sound and is left silent here; -1 when you only watch. */
export function rivals(boats: readonly Boat[], at: number, own: number, heading: number): Heard[] {
  const me = boats[at]!, s = Math.sin(heading), c = Math.cos(heading);
  const all = boats.map((b, n) => {
    const x = b.x - me.x, z = b.z - me.z, d = Math.hypot(x, z), speed = speedOf(b), nearer = d > 0.1 ? -((b.vx - me.vx) * x + (b.vz - me.vz) * z) / d : 0;
    return { loud: n === own ? 0 : Math.max(0, 1 - d / FAR) ** 2, side: Math.max(-1, Math.min(1, (z * s - x * c) / Math.max(WIDE, d))), speed, shift: 340 / (340 - Math.max(-60, Math.min(60, nearer))) };
  });
  // At the start all of them stand together.
  const sum = all.reduce((a, b) => a + b.loud, 0); if (sum > MOST) for (const o of all) o.loud *= MOST / sum;
  return all;
}
