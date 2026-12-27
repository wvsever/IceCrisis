import { createRandom } from '../simulation/math';
import type { SoundName } from './mapping';

/** Sounds made in code, for builds without the factory's recordings. Plain numbers, so they can be checked without a browser. */
export const RATE = 44100;
/** Length of the generated ambience. */
const BED = 13;

const TAU = 2 * Math.PI;
type Signal = Float32Array<ArrayBuffer>;
const silence = (seconds: number): Signal => new Float32Array(Math.round(seconds * RATE));
const fill = (seconds: number, f: (t: number) => number) => silence(seconds).map((_, i) => f(i / RATE));

/** Rises in `attack` seconds, then fades with time constant `decay`. */
const pluck = (t: number, attack: number, decay: number) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / decay));

/** Two-pole filter with a moving frequency. */
function filter(input: Signal, kind: 'low' | 'band', frequency: (t: number) => number, q = 0.7): Signal {
  let low = 0, band = 0;
  return input.map((x, i) => {
    const f = Math.min(1.4, 2 * Math.sin((Math.PI * Math.min(frequency(i / RATE), RATE / 6)) / RATE));
    low += f * band;
    band += f * (x - low - band / q);
    return kind === 'low' ? low : band / q;
  });
}

function mix(into: Signal, from: Signal, at = 0, gain = 1): Signal {
  const start = Math.round(at * RATE);
  for (let i = 0; i < from.length && start + i < into.length; i++) into[start + i]! += from[i]! * gain;
  return into;
}

function noise(seconds: number, random: () => number): Signal { return silence(seconds).map(() => random() * 2 - 1); }

/** Filtered noise with an envelope. */
const hiss = (seconds: number, random: () => number, kind: 'low' | 'band', frequency: (t: number) => number, shape: (t: number) => number, q?: number) =>
  filter(noise(seconds, random), kind, frequency, q).map((x, i) => x * shape(i / RATE));

/** A drop closing under water: a tone that rises as it fades. */
const bubble = (frequency: number, seconds: number) => {
  let phase = 0;
  return fill(seconds * 4, (t) => { phase += (TAU * frequency * (1 + (0.35 * t) / seconds)) / RATE; return Math.sin(phase) * pluck(t, 0.004, seconds); });
};

/** A struck block of ice: a soft tone with two quickly fading overtones. */
const chime = (frequency: number, decay: number, seconds = decay * 6) =>
  fill(seconds, (t) => (Math.sin(TAU * frequency * t) + 0.35 * Math.sin(TAU * frequency * 2.76 * t) * Math.exp(-t / (decay * 0.3)) + 0.12 * Math.sin(TAU * frequency * 5.4 * t) * Math.exp(-t / (decay * 0.12))) * pluck(t, 0.005, decay));

function tune(notes: readonly (readonly [number, number])[], decay: number): Signal {
  const out = silence(notes.at(-1)![1] + decay * 6);
  for (const [frequency, at] of notes) mix(out, chime(frequency, decay), at);
  return out;
}

/** Snow giving way: noise broken up into grains. */
function crunch(seconds: number, grains: number, brightness: number, random: () => number): Signal {
  const out = silence(seconds);
  for (let i = 0; i < grains; i++) {
    const u = i / grains;
    mix(out, hiss(0.03, random, 'band', () => brightness * (0.7 + 0.6 * random()), (t) => pluck(t, 0.002, 0.006 + 0.006 * random()), 1), u * seconds * 0.6 + random() * 0.008, (1 - u) * (0.4 + 0.6 * random()));
  }
  return out;
}

function water(seconds: number, size: number, random: () => number): Signal {
  const out = hiss(seconds, random, 'low', (t) => 500 + 5200 * size * Math.exp(-t / (seconds * 0.16)), (t) => pluck(t, 0.006, seconds * 0.17));
  const drops = Math.round(26 * size * seconds);
  for (let i = 0; i < drops; i++) mix(out, bubble(500 + 1300 * random() / Math.sqrt(size), 0.012 + 0.02 * random()), (0.05 + 0.6 * random()) * seconds, 0.14 * random());
  return out;
}

/** Wind and lapping water in stereo. The end runs into the beginning without a seam. */
function bed(random: () => number): Signal[] {
  const fade = 2, swell = (cycles: number, phase: number) => (t: number) => 0.5 + 0.5 * Math.sin((TAU * cycles * t) / BED + phase);
  const gust = swell(2, 0), breeze = swell(5, 2), lap = swell(6, 1), wash = swell(4, 4);
  return [0, 1].map((side) => {
    const long = BED + fade, wind = hiss(long, random, 'band', (t) => 260 + 240 * gust(t) + 60 * breeze(t), (t) => 0.35 + 0.65 * gust(t) * (0.7 + 0.3 * breeze(t)), 0.9);
    // A second filter takes off the hiss.
    const out = filter(wind, 'low', () => 800);
    mix(out, hiss(long, random, 'low', (t) => 420 + 380 * lap(t + side * 0.4), (t) => 0.25 + 0.75 * lap(t + side * 0.4) * wash(t)), 0, 0.55);
    const loop = out.slice(0, BED * RATE);
    for (let i = 0; i < fade * RATE; i++) { const u = (i / (fade * RATE)) * (Math.PI / 2); loop[i] = out[i]! * Math.sin(u) + out[BED * RATE + i]! * Math.cos(u); }
    return loop;
  });
}

const RECIPES: Record<SoundName, (random: () => number) => Signal | Signal[]> = {
  ambience: bed,
  // Paws push off: a scuff, then air.
  jump: (r) => mix(hiss(0.5, r, 'band', (t) => 350 + 1100 * Math.sin(Math.min(1, t / 0.32) * Math.PI), (t) => Math.sin(Math.min(1, t / 0.42) * Math.PI) ** 2, 1.2), crunch(0.14, 9, 1300, r), 0, 1.2),
  land: (r) => {
    let phase = 0;
    const body = fill(0.5, (t) => { phase += (TAU * (62 + 75 * Math.exp(-t / 0.03))) / RATE; return Math.sin(phase) * pluck(t, 0.004, 0.075); });
    return mix(mix(body, hiss(0.4, r, 'low', (t) => 300 + 1500 * Math.exp(-t / 0.05), (t) => pluck(t, 0.003, 0.06)), 0, 1.1), crunch(0.3, 16, 1700, r), 0.01, 0.8);
  },
  splash: (r) => water(1.7, 1, r),
  climb: (r) => {
    const out = silence(1.5);
    for (const at of [0.1, 0.45, 0.8]) mix(out, crunch(0.3, 16, 1900, r), at);
    for (let i = 0; i < 16; i++) mix(out, bubble(900 + 1200 * r(), 0.012 + 0.012 * r()), 0.1 + 1.1 * r(), 0.35 * r());
    return out;
  },
  catch: (r) => mix(mix(silence(0.9), clack(r)), tune([[784, 0], [1175, 0.09]], 0.1), 0.05, 0.55),
  step: (r) => crunch(0.13, 8, 1500, r),
  stroke: (r) => hiss(0.45, r, 'low', (t) => 400 + 700 * Math.sin(Math.min(1, t / 0.4) * Math.PI), (t) => Math.sin(Math.min(1, t / 0.45) * Math.PI) ** 2),
  // The two charge cues must not be confused: "let go" is high and clear, "full" is low and double.
  'landing-safe': () => chime(988, 0.055),
  'charge-full': () => tune([[330, 0], [330, 0.11]], 0.06),
  snap: clack,
  'fish-cue': (r) => { const out = silence(0.6); for (let i = 0; i < 4; i++) mix(out, bubble(620 + 160 * i + 60 * r(), 0.022), i * 0.11, 1 - i * 0.12); return out; },
  'fish-out': (r) => water(0.5, 0.45, r),
  'fish-in': (r) => water(0.65, 0.35, r),
  'streak-lost': () => tune([[440, 0], [349, 0.13]], 0.08),
  // A heartbeat, with an overtone that small speakers can play.
  'energy-low': () => fill(0.95, (t) => [0, 0.2, 0.55, 0.75].reduce((sum, at, i) => { const u = t - at; return sum + (i % 2 ? 0.7 : 1) * pluck(u, 0.012, 0.045) * (Math.sin(TAU * 98 * u) + 0.6 * Math.sin(TAU * 196 * u) + 0.25 * Math.sin(TAU * 392 * u)); }, 0)),
  arrive: () => tune([[523, 0], [659, 0.13], [784, 0.26], [1047, 0.42]], 0.22),
  tired: () => tune([[440, 0], [370, 0.22], [294, 0.46]], 0.2),
};

/** Teeth closing. */
function clack(random: () => number): Signal {
  const out = fill(0.16, (t) => (Math.sin(TAU * 640 * t) * pluck(t, 0.001, 0.012) + 0.7 * Math.sin(TAU * 1130 * t) * pluck(t, 0.001, 0.008)));
  return mix(out, hiss(0.05, random, 'band', () => 1800, (t) => pluck(t, 0.001, 0.006), 0.8), 0, 0.8);
}

/** One or two channels at 44.1 kHz; the level is set by whoever plays it. The same name always gives the same sound. */
export function synthesize(name: SoundName): Signal[] {
  const made = RECIPES[name](createRandom([...name].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7))), channels = Array.isArray(made) ? made : [made];
  if (name !== 'ambience') for (const data of channels) {
    // End in silence, so that nothing clicks.
    const tail = Math.min(data.length, Math.round(0.02 * RATE));
    for (let i = 0; i < tail; i++) data[data.length - 1 - i]! *= i / tail;
  }
  return channels;
}

/** Loudest 50 ms (or the average, for the ambience) as a fraction of full scale. */
export function loudness(channels: readonly Float32Array[], rate: number, average = false): number {
  const length = channels[0]!.length, window = average ? length : Math.min(length, Math.round(rate * 0.05));
  let sum = 0, best = 0;
  for (let i = 0; i < length; i++) {
    for (const c of channels) { sum += c[i]! ** 2; if (i >= window) sum -= c[i - window]! ** 2; }
    if (i >= window - 1) best = Math.max(best, sum);
  }
  return Math.sqrt(best / (window * channels.length));
}
