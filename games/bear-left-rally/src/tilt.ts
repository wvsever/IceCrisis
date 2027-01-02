/** The phone as a steering wheel: how far it is turned in the plane of its screen, told from where "up" is. No compass, so nothing drifts, and how far it leans back does not matter. Pure. */
import { turn } from '../../../arctic-engine/core/angles.ts';

const RAD = Math.PI / 180, { abs, max, min, sign } = Math;
/** A share from -1 to 1 without its first bit, which hands cannot hold still, and finer around the middle. */
export function shaped(v: number, dead: number, curve: number) { const far = min(1, max(0, (abs(v) - dead) / (1 - dead))); return far ? sign(v) * far ** curve : 0; }
/** From the two angles of `deviceorientation` in degrees: how far the phone is turned to the left from standing upright, in radians, and how much of "up" lies in its screen: 1 when it stands, 0 when it lies flat and the turn means nothing. */
export function turnedOf(beta: number, gamma: number) { const x = -Math.cos(beta * RAD) * Math.sin(gamma * RAD), y = Math.sin(beta * RAD); return { left: Math.atan2(x, y), firm: Math.hypot(x, y) }; }

export interface Feel { /** Degrees in the middle that do nothing. */ dead: number; /** Degrees for the whole wheel. */ lock: number; /** Above 1: finer around the middle. */ curve: number; /** Seconds in which a shake of the hands is smoothed away. */ calm: number }
export const FEEL: Feel = { dead: 3, lock: 45, curve: 1.2, calm: 0.045 };
/** The middle may be this far from level, so that an odd moment does not make it useless. */
const CROOKED = 20 * RAD;
export class TiltWheel {
  readonly feel: Feel; /** When the last good sample came, in milliseconds. */ heard = -Infinity;
  private left = Math.PI / 2; private firm = 0; private middle = Math.PI / 2; private off = 0;
  constructor(feel: Partial<Feel> = {}) { this.feel = { ...FEEL, ...feel }; }
  /** A sample. Browsers without the sensor send one with nothing in it; it does not count. */
  hear(beta: number | null, gamma: number | null, now: number) { if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return false; const { left, firm } = turnedOf(beta!, gamma!); this.left = left; this.firm = firm; this.heard = now; return true; }
  /** It lies too flat to tell. */ get flat() { return this.firm < 0.3; }
  /** As it is held now is straight on. Which of the two ways of lying on its side it is, is seen from the phone itself: browsers do not agree on the sign. */
  centre() { const level = this.left < 0 ? -Math.PI / 2 : Math.PI / 2; this.middle = this.flat ? level : level + max(-CROOKED, min(CROOKED, turn(this.left - level))); this.off = 0; }
  /** The wheel, -1 to 1, to the right above zero. */
  step(seconds: number) {
    // The flatter it lies, the less is believed, down to nothing.
    let to = -turn(this.left - this.middle); if (abs(to) > 2.4 && to * this.off < 0) to = sign(this.off) * Math.PI; to *= min(1, max(0, (this.firm - 0.15) / 0.2));
    this.off += (to - this.off) * (1 - Math.exp(-seconds / this.feel.calm)); const { dead, lock, curve } = this.feel; return shaped(this.off / RAD / lock, dead / lock, curve);
  }
}
