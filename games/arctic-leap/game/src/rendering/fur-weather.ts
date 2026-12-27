import { BEAR } from '../simulation/constants';
import { clamp } from '../simulation/math';
import type { BearMode } from '../simulation/simulation';

/** What water and snow have done to the coat. Decoration only; the simulation does not know it. */
export interface Weathering {
  /** Game time of this state in seconds. */
  time: number;
  mode: BearMode;
  /** 0 dry to 1 dripping, up to this height above the paws of the resting bear, in metres. */
  wet: number; line: number;
  /** Loose snow on the paws and lower legs, 0 to 1. */
  snow: number;
}

/** Seconds until a soaked coat is dry again, and until loose snow has fallen off. */
export const DRYING = 32, SHEDDING = 45;
/** A bear that falls in goes under up to here; later splashes reach this far above the water. */
const PLUNGE = 1, SPLASH = 0.1;
/** Water runs down the legs, which stay wet longest. */
const LAST_WET = 0.2;
const SOAKING = 0.25;

export const dryCoat = (time = 0): Weathering => ({ time, mode: 'ice', wet: 0, line: 0, snow: 0 });

/** The state at a later game time. `height` is that of the paws above the water, `speed` in metres per second. */
export function weather(before: Weathering, time: number, mode: BearMode, height: number, speed: number): Weathering {
  const seconds = time - before.time;
  // Time only runs backwards when a new run starts.
  if (seconds < 0) return { ...dryCoat(time), mode };
  let { wet, line, snow } = before;
  if (mode === 'swim') {
    wet = Math.min(1, wet + seconds / SOAKING);
    line = Math.max(line, before.mode === 'air' ? PLUNGE : -height + SPLASH);
    snow = 0;
  } else {
    wet = Math.max(0, wet - seconds / DRYING);
    line = wet ? Math.max(LAST_WET, line - (seconds * (PLUNGE - LAST_WET)) / DRYING) : 0;
    snow -= seconds / SHEDDING;
    if (mode === 'ice') {
      if (before.mode === 'air') snow += 0.45;
      snow += seconds * 0.06 * Math.min(1, speed / BEAR.runSpeed);
    }
    // Snow melts into a wet coat.
    snow = clamp(snow, 0, 1 - wet);
  }
  return { time, mode, wet, line, snow };
}
