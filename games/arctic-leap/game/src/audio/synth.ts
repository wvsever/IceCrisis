import { createRandom } from '../simulation/math';
import type { SoundName } from './mapping';

/** Sounds made in code, for builds without the factory's recordings. Plain numbers, so they can be checked without a browser. */
export const RATE = 44100;
/** Length of the generated ambience. */
const BED = 23;
/** Pace and length of the shake that dries the coat, as in `creatures/shake.ts` of the engine; a test compares them. */
export const SHAKING = { rate: 4.2, seconds: 1.5 };
/** Seconds from the start of a climb at which each paw comes down in the `climb` clip, and how much its claws scrape. */
export const CLIMB_GRIPS = [[0.29, 1], [0.38, 1], [1, 0.8], [1, 0.5], [1.17, 0.8], [1.21, 0.5]] as const;

const TAU = 2 * Math.PI;
type Signal = Float32Array<ArrayBuffer>;
const silence = (seconds: number): Signal => new Float32Array(Math.round(seconds * RATE));
const fill = (seconds: number, f: (t: number) => number) => silence(seconds).map((_, i) => f(i / RATE));

/** Rises in `attack` seconds, then fades with time constant `decay`. */
const pluck = (t: number, attack: number, decay: number) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / decay));

/** Two-pole filter with a moving frequency. A band has the same height at its middle for every `q`. */
function filter(input: Signal, kind: 'low' | 'band' | 'high', frequency: (t: number) => number, q = 0.7): Signal {
  let band = 0, low = 0, g = 0, scale = 0;
  const k = 1 / q;
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    // The frequency moves in steps of 0.4 ms: too short to hear, and much faster to make.
    if (i % 16 === 0) { g = Math.tan((Math.PI * Math.min(frequency(i / RATE), RATE * 0.45)) / RATE); scale = 1 / (1 + g * (g + k)); }
    const high = (input[i]! - (g + k) * band - low) * scale, b = g * high + band, l = g * b + low;
    band = g * high + b;
    low = g * b + l;
    out[i] = kind === 'low' ? l : kind === 'band' ? b * k : high;
  }
  return out;
}

function mix(into: Signal, from: Signal, at = 0, gain = 1): Signal {
  const start = Math.round(at * RATE);
  for (let i = 0; i < from.length && start + i < into.length; i++) into[start + i]! += from[i]! * gain;
  return into;
}

function noise(seconds: number, random: () => number): Signal { return silence(seconds).map(() => random() * 2 - 1); }

/** Noise with more low than high in it, like wind and spray. `every` is 2 for a signal at half the rate. */
function softNoise(seconds: number, random: () => number, every = 1): Signal {
  let a = 0, b = 0, c = 0;
  const p = 0.997 ** every, q = 0.96 ** every, r = 0.7 ** every;
  return noise(seconds, random).map((w) => { a = p * a + 10 * (1 - p) * w; b = q * b + 2 * (1 - q) * w; c = r * c + (1 - r) * w * 2 / 3; return a + b + c + 0.05 * w; });
}

const shaped = (input: Signal, shape: (t: number) => number) => input.map((x, i) => x * shape(i / RATE));
/** Filtered noise with an envelope. */
const hiss = (seconds: number, random: () => number, kind: 'low' | 'band' | 'high', frequency: (t: number) => number, shape: (t: number) => number, q?: number) =>
  shaped(filter(noise(seconds, random), kind, frequency, q), shape);
/** The same with soft noise. */
const rush = (seconds: number, random: () => number, frequency: (t: number) => number, shape: (t: number) => number, q?: number) =>
  shaped(filter(softNoise(seconds, random), 'band', frequency, q), shape);

/** A bubble closing under water: a tone that rises as it fades. */
const bubble = (frequency: number, seconds: number, rise = 0.3) => {
  let phase = 0;
  return fill(seconds * 6, (t) => { phase += (TAU * frequency * (1 + (rise * t) / seconds)) / RATE; return Math.sin(phase) * pluck(t, 0.0015, seconds); });
};

/** Falling drops, most of them early. The size of a bubble sets its pitch and how long it rings, as in real water. */
function drops(into: Signal, random: () => number, count: number, from: number, to: number, low: number, high: number, gain: number): Signal {
  for (let i = 0; i < count; i++) {
    const f = low * (high / low) ** random();
    mix(into, bubble(f, 14 / f + 0.002, 0.15 + 0.5 * random()), from + (to - from) * random() ** 1.6, gain * random() * (low / f) ** 0.4);
  }
  return into;
}

/** A line that wanders between 0 and 1, with a new goal every so many seconds. */
function wander(random: () => number, every: number, seconds: number): (t: number) => number {
  const goals = Array.from({ length: Math.ceil(seconds / every) + 3 }, random);
  return (t) => { const i = Math.floor(t / every), u = t / every - i, w = u * u * (3 - 2 * u); return goals[i]! * (1 - w) + goals[i + 1]! * w; };
}

/** The same line, worked out only every 5 ms and straight in between: for slow changes in long sounds. Ask it in order of time. */
function smooth(line: (t: number) => number): (t: number) => number {
  let step = -1, from = 0, to = 0;
  return (t) => {
    const now = Math.floor(t * 200);
    if (now !== step) { from = now === step + 1 && step >= 0 ? to : line(now / 200); to = line((now + 1) / 200); step = now; }
    return from + (to - from) * (t * 200 - now);
  };
}

/** Sound coming back late and dull from far ice. */
function echo(sound: Signal, random: () => number, seconds: number, brightness: number, gain: number): Signal {
  const out = mix(silence(sound.length / RATE + seconds), sound), dull = [1, 0.8, 0.6, 0.45].map((part) => filter(sound, 'low', () => brightness * part));
  for (let i = 0; i < 26; i++) {
    const at = 0.06 + seconds * 0.8 * random() ** 1.4;
    mix(out, dull[Math.min(3, Math.floor((4 * at) / seconds))]!, at, gain * (random() * 2 - 1) * Math.exp((-2.6 * at) / seconds));
  }
  return out;
}

/** A struck block of ice: a soft tone with two quickly fading overtones. */
const chime = (frequency: number, decay: number, seconds = decay * 6) =>
  fill(seconds, (t) => (Math.sin(TAU * frequency * t) + 0.35 * Math.sin(TAU * frequency * 2.76 * t) * Math.exp(-t / (decay * 0.3)) + 0.12 * Math.sin(TAU * frequency * 5.4 * t) * Math.exp(-t / (decay * 0.12))) * pluck(t, 0.005, decay));

function tune(notes: readonly (readonly [number, number])[], decay: number): Signal {
  const out = silence(notes.at(-1)![1] + decay * 6);
  for (const [frequency, at] of notes) mix(out, chime(frequency, decay), at);
  return out;
}

/** Cold snow giving way under a weight: a soft thud, then grains that squeak against each other. */
function snow(seconds: number, grains: number, weight: number, random: () => number): Signal {
  const out = hiss(seconds, random, 'low', () => 190, (t) => 2 * weight * pluck(t, 0.006, 0.022), 0.9);
  for (let i = 0; i < grains; i++) {
    const u = random() ** 1.3, pitch = 1100 + 3400 * random();
    mix(out, hiss(0.012, random, 'band', () => pitch, (t) => pluck(t, 0.0008, 0.0025), 1.8), 0.008 + u * seconds * 0.55, (1 - 0.7 * u) * (0.25 + 0.5 * random()));
  }
  return mix(out, hiss(seconds * 0.5, random, 'band', () => 2300, (t) => pluck(t, 0.025, 0.025), 0.8), 0.01, 0.22);
}

/** Wind in gusts, and water slapping into the hollows of the ice, in stereo. The end runs into the beginning without a seam. */
function bed(random: () => number): Signal[] {
  const fade = 2, long = BED + fade, gust = wander(random, 2.3, long), flutter = wander(random, 0.35, long);
  const sides = [0, 1].map(() => {
    // Wind has nothing above some 3 kHz, so it is made at half the rate, where time runs twice as fast and every pitch counts double.
    const air = filter(filter(softNoise(long / 2, random, 2), 'high', () => 260), 'high', () => 260), own = wander(random, 1.1, long);
    const blow = (kind: 'low' | 'band', pitch: (t: number) => number, loud: (t: number) => number, q?: number) => shaped(filter(air, kind, (t) => 2 * pitch(2 * t), q), smooth((t) => loud(2 * t)));
    const wind = blow('low', (t) => 260 + 420 * gust(t), (t) => (0.25 + 0.75 * gust(t)) * (0.8 + 0.2 * flutter(t)));
    // A gust whistles a little and hisses over the snow.
    mix(wind, blow('band', (t) => 520 + 380 * gust(t) + 90 * own(t), (t) => 0.35 * gust(t) ** 2, 5));
    mix(wind, blow('band', (t) => 1900 + 900 * gust(t), (t) => 0.22 * gust(t) ** 2, 1.2));
    const out = silence(long);
    for (let i = 0; i < wind.length; i++) { out[2 * i] = wind[i]!; out[2 * i + 1] = (wind[i]! + (wind[i + 1] ?? 0)) / 2; }
    const loop = out.slice(0, BED * RATE);
    for (let i = 0; i < fade * RATE; i++) { const u = (i / (fade * RATE)) * (Math.PI / 2); loop[i] = out[i]! * Math.sin(u) + out[BED * RATE + i]! * Math.cos(u); }
    return loop;
  });
  const waves = [silence(BED), silence(BED)];
  for (let at = 0.8; at < BED - 1.2; at += 0.5 + 1.5 * random()) {
    const hollow = 210 + 170 * random(), side = random(), force = 0.5 + 0.5 * random();
    const slap = mix(silence(1.1), hiss(0.5, random, 'low', (t) => 250 + 1100 * Math.exp(-t / 0.09), (t) => pluck(t, 0.03, 0.09)), 0, 0.8);
    mix(slap, hiss(0.4, random, 'band', () => hollow, (t) => pluck(t, 0.01, 0.08), 6), 0.015, 0.9);
    drops(slap, random, 9, 0.04, 0.6, 420, 1500, 0.35);
    waves.forEach((wave, i) => mix(wave, slap, at, force * Math.sqrt(i ? side : 1 - side)));
  }
  const level = loudness(sides, RATE, true) / loudness(waves, RATE, true);
  return sides.map((side, i) => mix(side, waves[i]!, 0, level));
}

/** Teeth closing on something wet. */
const bite = (random: () => number) => mix(hiss(0.16, random, 'band', () => 1500, (t) => 1.2 * pluck(t, 0.0006, 0.006), 1), hiss(0.12, random, 'low', () => 420, (t) => pluck(t, 0.003, 0.025), 1), 0.004, 1.8);

/** How many different versions of a sound lie behind each other in its clip, all of the same length. */
export const TAKES: Partial<Record<SoundName, number>> = { step: 4 };

const RECIPES: Record<SoundName, (random: () => number) => Signal | Signal[]> = {
  ambience: bed,
  // Paws push off: a scuff, then air.
  jump: (r) => mix(rush(0.5, r, (t) => 350 + 1100 * Math.sin(Math.min(1, t / 0.32) * Math.PI), (t) => Math.sin(Math.min(1, t / 0.42) * Math.PI) ** 2, 1.2), snow(0.24, 40, 0.8, r), 0, 0.8),
  land: (r) => {
    let phase = 0;
    const body = fill(0.5, (t) => { phase += (TAU * (62 + 75 * Math.exp(-t / 0.03))) / RATE; return Math.sin(phase) * pluck(t, 0.004, 0.075); });
    return mix(mix(body, hiss(0.4, r, 'low', (t) => 300 + 1500 * Math.exp(-t / 0.05), (t) => pluck(t, 0.003, 0.06)), 0, 1.1), snow(0.4, 90, 0.4, r), 0.01, 1.1);
  },
  // The body hits the water, the hollow behind it closes with a deep gulp, and the spray falls back.
  splash: (r) => {
    const out = silence(2.1);
    let blow = 0, gulp = 0;
    mix(out, fill(0.5, (t) => { blow += (TAU * (58 + 60 * Math.exp(-t / 0.04))) / RATE; return Math.sin(blow) * pluck(t, 0.003, 0.08); }), 0, 1.1);
    mix(out, hiss(0.4, r, 'low', (t) => 900 + 5200 * Math.exp(-t / 0.03), (t) => pluck(t, 0.002, 0.05)), 0, 1.3);
    mix(out, fill(0.5, (t) => { gulp += (TAU * (120 + 260 * t)) / RATE; return Math.sin(gulp) * Math.sin(Math.PI * Math.min(1, t / 0.4)) ** 2; }), 0.11, 0.55);
    mix(out, rush(1.8, r, (t) => 2600 - 900 * t, (t) => pluck(t, 0.09, 0.32), 0.6), 0.06, 0.9);
    return drops(out, r, 90, 0.1, 1.7, 350, 2600, 0.4);
  },
  // Claws and paws come down when they do in the picture, the belly slides over the edge, and water runs off.
  climb: (r) => {
    const out = silence(1.58);
    for (const [at, claws] of CLIMB_GRIPS) {
      for (let i = 0; i < 34 * claws; i++) { const pitch = 2600 + 2600 * r(); mix(out, hiss(0.012, r, 'band', () => pitch, (t) => pluck(t, 0.0004, 0.003), 5), at + i * 0.0065 + 0.004 * r(), 1.3 * (1 - i / 40)); }
      mix(out, hiss(0.1, r, 'low', () => 240, (t) => pluck(t, 0.004, 0.025)), at, 5 * claws);
    }
    mix(out, rush(0.6, r, () => 1300, (t) => Math.sin(Math.PI * Math.min(1, t / 0.55)) ** 2 * (0.6 + 0.4 * Math.sin(41 * t))), 0.45, 0.8);
    mix(out, hiss(1.4, r, 'band', () => 3000, (t) => pluck(t, 0.1, 0.4), 0.6), 0, 0.12);
    return drops(out, r, 110, 0, 1.4, 600, 3000, 0.22);
  },
  // The bite, and a wet fish beating against the snout.
  catch: (r) => {
    const out = mix(silence(0.8), bite(r));
    for (let i = 0; i < 5; i++) { const pitch = 900 + 500 * r(); mix(out, hiss(0.06, r, 'band', () => pitch, (t) => pluck(t, 0.002, 0.01), 0.9), 0.13 + i * 0.085 + 0.015 * r(), 0.7 * 0.75 ** i); }
    return drops(out, r, 14, 0.02, 0.5, 900, 3000, 0.3);
  },
  step: (r) => {
    const takes = TAKES.step!, out = silence(0.24 * takes);
    // The paws of one bear weigh the same: only the grain differs.
    for (let i = 0; i < takes; i++) mix(out, ended(snow(0.24, 46, 1, r)), 0.24 * i);
    return out;
  },
  stroke: (r) => drops(hiss(0.55, r, 'low', (t) => 400 + 700 * Math.sin(Math.min(1, t / 0.4) * Math.PI), (t) => Math.sin(Math.min(1, t / 0.45) * Math.PI) ** 2), r, 10, 0.12, 0.5, 450, 1500, 0.12),
  // Out through a wide throat, and a softer breath in.
  breath: (r) => {
    const air = noise(1.15, r), out = (t: number) => (t < 0.75 ? Math.sin(Math.PI * (t / 0.75) ** 0.6) ** 1.6 : 0), back = (t: number) => (t > 0.82 ? 0.3 * Math.sin(Math.PI * Math.min(1, (t - 0.82) / 0.33)) ** 2 : 0);
    const sound = shaped(filter(air, 'band', (t) => 480 - 120 * t, 2.2), out);
    mix(sound, shaped(filter(air, 'band', () => 1150, 3), out), 0, 0.55);
    return mix(sound, shaped(filter(air, 'band', () => 2500, 2), (t) => 0.22 * out(t) + back(t)));
  },
  // Wet hair slaps from side to side, once for every half turn of the body.
  shake: (r) => {
    const beat = (t: number) => Math.abs(Math.sin(TAU * SHAKING.rate * t)), wave = (t: number) => Math.sin(Math.PI * Math.min(1, t / SHAKING.seconds)) ** 0.7 * beat(t) ** 2.5;
    const out = mix(silence(SHAKING.seconds), rush(SHAKING.seconds, r, (t) => 700 + 700 * beat(t), wave, 0.8), 0, 1.4);
    mix(out, hiss(SHAKING.seconds, r, 'high', () => 3200, wave), 0, 0.16);
    return drops(out, r, 80, 0.1, 1.35, 1200, 4200, 0.22);
  },
  // Far away: a sharp break whose high tones arrive first, a deep boom, and the echo between the icebergs.
  'ice-crack': (r) => {
    const out = silence(0.5);
    for (const [at, gain] of [[0, 1], [0.035 + 0.03 * r(), 0.5], [0.11 + 0.05 * r(), 0.3]] as const) {
      let phase = 0;
      mix(out, hiss(0.03, r, 'high', () => 1500, (t) => pluck(t, 0.0004, 0.004)), at, gain);
      mix(out, fill(0.2, (t) => { phase += (TAU * (170 + 2600 * Math.exp(-t / 0.016))) / RATE; return Math.sin(phase) * pluck(t, 0.001, 0.035); }), at, gain * 0.7);
    }
    return echo(mix(out, hiss(0.45, r, 'low', () => 130, (t) => pluck(t, 0.004, 0.12), 2), 0.01, 2.2), r, 1.9, 1500, 0.5);
  },
  // Floes rubbing: ice that sticks and slips many times a second.
  'ice-groan': (r) => {
    const seconds = 2.2, pull = wander(r, 0.28, seconds);
    let phase = 0, slip = 0;
    const rub = fill(seconds, (t) => {
      phase += (34 + 50 * pull(t)) / RATE;
      if (phase >= 1) { phase -= 1; slip = 0.5 + 0.5 * r(); }
      return slip * Math.exp(-9 * phase) * Math.sin(Math.PI * Math.min(1, t / seconds)) ** 1.5;
    });
    return echo(mix(mix(filter(rub, 'band', () => 190, 7), filter(rub, 'band', () => 430, 9), 0, 0.6), filter(rub, 'band', () => 910, 10), 0, 0.25), r, 0.8, 900, 0.35);
  },
  // The two charge cues must not be confused: "let go" is high and clear, "full" is low and double.
  'landing-safe': () => chime(988, 0.055),
  'charge-full': () => tune([[330, 0], [330, 0.11]], 0.06),
  snap: clack,
  'fish-cue': (r) => { const out = silence(0.6); for (let i = 0; i < 4; i++) mix(out, bubble(620 + 160 * i + 60 * r(), 0.022), i * 0.11, 1 - i * 0.12); return out; },
  'fish-out': (r) => drops(mix(silence(0.75), hiss(0.3, r, 'band', (t) => 900 + 2600 * Math.min(1, t / 0.07), (t) => pluck(t, 0.035, 0.04), 0.7)), r, 30, 0.05, 0.65, 800, 3400, 0.4),
  // A narrow body goes in head first: a short slap and two bubbles.
  'fish-in': (r) => {
    const out = mix(silence(0.8), hiss(0.2, r, 'low', (t) => 700 + 3800 * Math.exp(-t / 0.012), (t) => pluck(t, 0.001, 0.018)), 0, 1.2);
    mix(mix(out, bubble(330, 0.05, 0.8), 0.045, 0.7), bubble(520, 0.03, 0.8), 0.11, 0.35);
    return drops(out, r, 22, 0.06, 0.6, 700, 2600, 0.35);
  },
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

/** End in silence, so that nothing clicks. */
function ended(data: Signal): Signal {
  const tail = Math.min(data.length, Math.round(0.02 * RATE));
  for (let i = 0; i < tail; i++) data[data.length - 1 - i]! *= i / tail;
  return data;
}

/** One or two channels at 44.1 kHz; the level is set by whoever plays it. The same name always gives the same sound. */
export function synthesize(name: SoundName): Signal[] {
  const made = RECIPES[name](createRandom([...name].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7))), channels = Array.isArray(made) ? made : [made];
  if (name !== 'ambience') channels.forEach(ended);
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
