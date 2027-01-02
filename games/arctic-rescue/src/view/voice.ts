/** When a cub makes itself heard, besides the calls of one that nobody has seen. Pure. The words on the screen say the same, so nobody needs the sound. */
import { RATE } from '../../../../arctic-engine/sim/floes.ts';
import type { Cub } from '../sim/rescue.ts';

export type Voice = 'whine' | 'yelp' | 'coo';
export interface Heard { mode: Cub['mode']; wet: boolean; warm: boolean; /** Tick of its last sound. */ at: number }
export const newHeard = (c: Cub, tick: number): Heard => ({ mode: c.mode, wet: c.body.mode === 'swim', warm: c.warmth >= 90, at: tick });
/** Ticks between two sounds of a cub that goes on asking for help. */ const AGAIN = 4 * RATE;
/** What it says now, or null. Keeps in `h` what was. */
export function says(h: Heard, c: Cub, tick: number): Voice | null {
  const wet = c.body.mode === 'swim', warm = c.warmth >= 90 || (h.warm && c.warmth > 80), led = c.mode !== 'lost'; let out: Voice | null = null;
  if (wet && !h.wet) out = 'yelp';
  // Calmed, home, or warm again.
  else if (led && (h.mode === 'lost' || (c.mode === 'safe' && h.mode !== 'safe') || (warm && !h.warm))) out = 'coo';
  else if (led && c.mode !== 'safe' && tick - h.at >= AGAIN && (c.mode === 'blocked' || c.mode === 'wait' || wet || c.warmth < 30)) out = 'whine';
  Object.assign(h, { mode: c.mode, wet, warm }); if (out) h.at = tick; return out;
}
