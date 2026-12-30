import { createRandom, lerp } from '../simulation/math';
import { varied, type Cue } from './mapping';

/** What the picture shows that is not a moment of the game. */
export interface Seen {
  /** Game time in seconds: it stops with the game. */
  time: number;
  /** Breaths so far, and how hard the bear breathes, from 0 to 1. */
  breaths: number;
  effort: number;
  /** Seconds into the shake that dries the coat, 0 when there is none. */
  shake: number;
}

/** Seconds before the ice is first heard, and then between two times. */
const QUIET = [7, 15] as const, PAUSE = [14, 34] as const;

/** Sounds that follow the picture, not the rules: breathing, shaking dry, and ice far away. Never says anything about play. */
export class Life {
  private random = createRandom(4711);
  private time = 0;
  private breaths = 0;
  private shake = 0;
  private ice = 0;

  constructor() { this.reset(); }

  private reset() {
    this.random = createRandom(4711);
    this.time = this.breaths = this.shake = 0;
    this.ice = lerp(...QUIET, this.random());
  }

  /** Call once per picture. `still` says that the shake broke off and must fall silent. */
  follow(seen: Seen): { cues: Cue[]; still: boolean } {
    // A new run starts at zero again.
    if (seen.time < this.time) this.reset();
    const cues: Cue[] = [], { random } = this;
    if (seen.breaths > this.breaths) {
      const cue = varied('breath', lerp(0.5, 1.2, seen.effort), 0, random);
      // A tired bear breathes faster.
      cues.push({ ...cue, rate: cue.rate * lerp(0.9, 1.15, seen.effort) });
    }
    if (seen.shake > 0 && this.shake === 0) cues.push(varied('shake', 1, 0, random));
    if (seen.time >= this.ice) {
      this.ice = seen.time + lerp(...PAUSE, random());
      cues.push(varied(random() < 0.6 ? 'ice-crack' : 'ice-groan', lerp(0.4, 1, random()), lerp(-0.7, 0.7, random()), random));
    }
    const still = this.shake > 0 && seen.shake === 0;
    this.time = seen.time;
    this.breaths = seen.breaths;
    this.shake = seen.shake;
    return { cues, still };
  }
}
