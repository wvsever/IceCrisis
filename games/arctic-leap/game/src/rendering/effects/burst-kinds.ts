import type { QualityName } from '../quality';

/** What a particle of a burst on the graphics card is. The part behind the point is a number of its own that makes it differ from others. */
export const BURST = { drop: 0, chunk: 1, powder: 2, sheet: 3, breath: 4, grain: 5, mist: 6, shade: 7 } as const;
/** Downward pull in metres per second squared. Powder, mist and breath are carried by the air: with their drag they only sink or rise slowly. */
export const PULL = { heavy: 9.81, powder: 0.45, mist: 1.6, breath: -0.5 } as const;
/** Snow in the air scatters blue light on from the snow and the sky around it, so it is never as warm as the sun on it. */
export const SNOW_TINT = [0.90, 1.0, 1.18] as const;
/** No particle lives longer than this after its event, in seconds. */
export const BURST_SECONDS = 2.8;

export interface BurstAmounts {
  /** Particles when the bear or a fish hits the water, for a stroke, a landing and per running step. */
  splash: number; fish: number; stroke: number; kick: number; puff: number;
  /** Drops per second from a wet coat, per pulse of a shake, and puffs in one breath. */
  drips: number; shake: number; breath: number;
}

/** The game on WebGPU. Most of them are only a few pixels large; the few wide ones are a fixed share of an event. */
export const BURSTS: Record<QualityName, BurstAmounts & { capacity: number; flakes: number }> = {
  low: { capacity: 4096, splash: 1700, fish: 160, stroke: 20, kick: 360, puff: 22, drips: 60, shake: 60, breath: 5, flakes: 2600 },
  medium: { capacity: 8192, splash: 3400, fish: 300, stroke: 36, kick: 560, puff: 46, drips: 160, shake: 140, breath: 8, flakes: 10000 },
  high: { capacity: 16384, splash: 7000, fish: 560, stroke: 64, kick: 1200, puff: 90, drips: 330, shake: 300, breath: 12, flakes: 24000 },
};

/** Share of the flakes that falls in each light: few in clear weather, many under clouds and at night. */
export const SNOWFALL: Record<string, number> = { daylight: 0.45, 'golden-hour': 0.55, overcast: 1, aurora: 0.85 };
export const flakesIn = (quality: QualityName, light: string) => Math.round(BURSTS[quality].flakes * (SNOWFALL[light] ?? SNOWFALL.daylight!));
