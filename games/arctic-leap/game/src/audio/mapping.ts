import { SOUND_IDS } from '../assets/ids';
import type { Moment } from '../feedback/moments';
import { clamp } from '../simulation/math';

/** Sounds that exist only as generated ones. */
export const GENERATED = ['step', 'stroke', 'charge-full', 'landing-safe', 'snap', 'fish-cue', 'fish-out', 'fish-in', 'streak-lost', 'energy-low', 'arrive', 'tired', 'breath', 'shake', 'ice-crack', 'ice-groan'] as const;
export type SoundName = (typeof SOUND_IDS)[number] | (typeof GENERATED)[number];
/** Everything except the ambience, which loops by itself. */
export type CueName = Exclude<SoundName, 'ambience'>;

interface CueRule {
  /** Loudness of its loudest 50 ms, in dB below full scale. Recordings and stand-ins are both brought to this level. */
  level: number;
  /** Most copies at once, and seconds between two starts. */
  copies: number;
  pause: number;
  /** Who gives way when too much sounds at once: the lowest. */
  rank: number;
  /** Quietens the ambience for a moment. */
  ducks?: boolean;
  /** Largest random change of speed (and so of pitch). Cues that carry information keep theirs. */
  vary: number;
}

export const AMBIENCE_LEVEL = -34;
export const CUES: Record<CueName, CueRule> = {
  'landing-safe': { level: -20, copies: 1, pause: 0.12, rank: 9, ducks: true, vary: 0 },
  'charge-full': { level: -23, copies: 1, pause: 0.2, rank: 8, ducks: true, vary: 0 },
  'energy-low': { level: -22, copies: 1, pause: 1, rank: 8, ducks: true, vary: 0 },
  arrive: { level: -18, copies: 1, pause: 1, rank: 9, ducks: true, vary: 0 },
  tired: { level: -20, copies: 1, pause: 1, rank: 9, ducks: true, vary: 0 },
  catch: { level: -16, copies: 1, pause: 0.1, rank: 8, ducks: true, vary: 0.03 },
  splash: { level: -15, copies: 1, pause: 0.3, rank: 7, ducks: true, vary: 0.05 },
  land: { level: -16, copies: 1, pause: 0.1, rank: 7, ducks: true, vary: 0.06 },
  jump: { level: -19, copies: 1, pause: 0.1, rank: 6, ducks: true, vary: 0.05 },
  climb: { level: -19, copies: 1, pause: 0.3, rank: 5, vary: 0.04 },
  'streak-lost': { level: -25, copies: 1, pause: 0.5, rank: 5, vary: 0 },
  snap: { level: -23, copies: 1, pause: 0.1, rank: 5, vary: 0.05 },
  'fish-out': { level: -22, copies: 2, pause: 0.05, rank: 4, vary: 0.08 },
  'fish-in': { level: -21, copies: 2, pause: 0.05, rank: 3, vary: 0.08 },
  'fish-cue': { level: -26, copies: 2, pause: 0.05, rank: 4, vary: 0.05 },
  stroke: { level: -29, copies: 2, pause: 0.2, rank: 2, vary: 0.1 },
  step: { level: -29, copies: 3, pause: 0.04, rank: 1, vary: 0.12 },
  shake: { level: -20, copies: 1, pause: 1, rank: 3, vary: 0.02 },
  breath: { level: -31, copies: 2, pause: 0.5, rank: 1, vary: 0.05 },
  // Far away and without meaning for the player, so never loud enough to startle.
  'ice-crack': { level: -27, copies: 1, pause: 5, rank: 0, vary: 0.2 },
  'ice-groan': { level: -31, copies: 1, pause: 5, rank: 0, vary: 0.15 },
};

/** Where the player listens from: at the bear, facing the way the camera looks. */
export interface Ears { x: number; z: number; yaw: number }
export interface Cue { name: CueName; /** Factor on the level. */ gain: number; pan: number; rate: number }

/** Beyond these distances a fish is not worth a voice. */
const FISH_REACH = { 'fish-cue': 13, 'fish-out': 24, 'fish-in': 24 } as const;

/** Distance halves the loudness every six metres or so; the side comes from the camera. */
export function placeSound(at: { x: number; z: number }, ears: Ears): { gain: number; pan: number; distance: number } {
  const dx = at.x - ears.x, dz = at.z - ears.z, distance = Math.hypot(dx, dz);
  // With Y up and +Z ahead, the right-hand side is -X.
  const right = -dx * Math.cos(ears.yaw) + dz * Math.sin(ears.yaw);
  return { distance, gain: 1 / (1 + (distance / 6) ** 2), pan: clamp((right / Math.max(distance, 2)) * 0.7, -0.7, 0.7) };
}

/** The sound for a moment, or null when it is silent. `random` belongs to the sound alone. */
export function cueFor(moment: Moment, ears: Ears, random: () => number): Cue | null {
  let name: CueName, gain = 1, pan = 0;
  switch (moment.type) {
    case 'step': name = 'step'; gain = moment.running ? 1 : 0.6; break;
    case 'launch': name = 'jump'; gain = clamp(moment.speed / 7, 0.6, 1.1); break;
    case 'land': name = 'land'; gain = clamp(moment.speed / 7, 0.5, 1.15); break;
    case 'splash': name = 'splash'; gain = clamp(moment.speed / 7, 0.6, 1.1); break;
    case 'end': name = moment.arrived ? 'arrive' : 'tired'; break;
    case 'fish-cue': case 'fish-out': case 'fish-in': {
      const place = placeSound(moment.position, ears);
      if (place.distance > FISH_REACH[moment.type]) return null;
      ({ gain, pan } = place);
      name = moment.type;
      break;
    }
    case 'stroke': case 'charge-full': case 'landing-safe': case 'climb': case 'snap': case 'catch': case 'streak-lost': case 'energy-low': name = moment.type; break;
    // A cancelled or starting charge, a missed snap and standing up again are shown, not heard.
    default: return null;
  }
  return varied(name, gain, pan, random);
}

/** No two alike: up to 1.5 dB louder or softer, and a little faster or slower. */
export function varied(name: CueName, gain: number, pan: number, random: () => number): Cue {
  const { vary } = CUES[name];
  return { name, gain: gain * (vary ? 10 ** (((random() * 2 - 1) * 1.5) / 20) : 1), pan, rate: 1 + (random() * 2 - 1) * vary };
}

export interface Playing { name: CueName; start: number; end: number }
export const MAX_VOICES = 12;

/** Whether a new sound may start at `now`, and which running one it replaces (an index, or -1). */
export function admit(playing: readonly Playing[], name: CueName, now: number): { play: boolean; replaces: number } {
  const refuse = { play: false, replaces: -1 }, active = playing.map((p, i) => ({ ...p, i })).filter((p) => p.end > now), rule = CUES[name];
  const same = active.filter((p) => p.name === name);
  if (same.some((p) => now - p.start < rule.pause)) return refuse;
  const oldest = (list: typeof active) => list.reduce((a, b) => (b.start < a.start ? b : a)).i;
  if (same.length >= rule.copies) return { play: true, replaces: oldest(same) };
  if (active.length < MAX_VOICES) return { play: true, replaces: -1 };
  const lowest = Math.min(...active.map((p) => CUES[p.name].rank));
  return lowest > rule.rank ? refuse : { play: true, replaces: oldest(active.filter((p) => CUES[p.name].rank === lowest)) };
}
