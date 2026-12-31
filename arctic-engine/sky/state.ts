/**
 * The light of a moment as plain data: where the sun stands, what sky, clouds and air look like, how much light the film takes in.
 * Two states blend into one in between, and weather comes over any of them. Nothing here draws; `light.ts` hands a state to the materials.
 */
import { Vector3 } from 'three';

/** Linear light, unless it says otherwise. */
export type Rgb = readonly [number, number, number];
export interface NightSky {
  /** How much of this there is: 0 by day, 1 at dusk and at night. */ much: number;
  /** Added between the glow and the dark sky, on the side of the sun. */ rose: Rgb;
  /** On the other side: the last light on the air, and below it the shadow of the earth. */ belt: Rgb; shade: Rgb;
  /** How bright the stars are, and the northern lights. */ stars: number; aurora: number;
}
export interface LightState {
  /** The direction to the sun or the moon, one long. */ sun: Vector3;
  /** Its colour, how strong it is as a lamp, and how dark its shadows are, 0 to 1. */ colour: Rgb; strength: number; shade: number;
  /** The sky low over the horizon, and what is added to it towards the sun. The far air has the same colours. */ horizon: Rgb; glow: Rgb;
  /** The sky higher up, and straight above. */ high: Rgb; top: Rgb;
  /** The wide shine around the sun, and the glare of its disc. */ shine: Rgb; glare: Rgb;
  /** Clouds in their own shade, and in the sun. */ dim: Rgb; lit: Rgb;
  /** What comes back from snow and water below. */ below: Rgb;
  /** How strong the light of the sky is on everything, and an even light on top of that. */ ambient: number; fill: number;
  /** How much light the film needs. */ exposure: number;
  /** Colour of spray, snow and dust in the finished picture, as a share of white. */ air: Rgb;
  /** Light that ice lets through, as a share of what it is by day. */ through: number;
  /** The sun and the sky on the coarse shapes that are seen in the water. */ mirrorSun: Rgb; mirrorSky: Rgb;
  /** Metres that you can see. */ sees: number;
  /** How closed the clouds are, 0 to 1; how clearly the sun is seen through them as a disc; how much dark and light they show. */ closed: number; disc: number; fine: number;
  /** A closed sky: its light as you see it, what the sun adds to that on its side, and its light on things. */ grey: Rgb; greyGlow: Rgb; cover: Rgb;
  night: NightSky;
}

type Part = number | readonly number[] | { readonly [name: string]: Part };
const line = (a: number, b: number, k: number) => a + (b - a) * k;
/** Light goes by shares, as the eye sees it: evenly in numbers, a day would stay bright nearly until it is night. */
const DARK = 0.004, fade = (a: number, b: number, k: number) => Math.max(0, (a + DARK) * ((b + DARK) / (a + DARK)) ** k - DARK);
function mixed(a: Part, b: Part, k: number): Part {
  if (typeof a === 'number') return line(a, b as number, k);
  if (Array.isArray(a)) return a.map((v: number, n) => fade(v, (b as readonly number[])[n]!, k));
  return Object.fromEntries(Object.entries(a).map(([name, v]) => [name, mixed(v, (b as Record<string, Part>)[name]!, k)]));
}
const less = ([r, g, b]: Rgb, k: number): Rgb => [r * k, g * k, b * k];
const times = ([r, g, b]: Rgb, [x, y, z]: Rgb): Rgb => [r * x, g * y, b * z];

/** Radians that a sun may move from one state to the next. */
const MOVES = 0.7;
/**
 * The light between two states: `k` 0 is `a`, 1 is `b`. A sun that stands close to the other one goes there. One that stands far away, as the moon does,
 * would race across the sky with all the shadows. It fades out where it is, and then the other comes up.
 */
export function blend(a: LightState, b: LightState, k: number): LightState {
  if (k <= 0) return a; if (k >= 1) return b;
  const { sun: from, ...x } = a, { sun: to, ...y } = b, apart = from.angleTo(to);
  const l = { ...(mixed(x as unknown as Part, y as unknown as Part, k) as unknown as typeof x), sees: fade(a.sees, b.sees, k), strength: fade(a.strength, b.strength, k), fill: fade(a.fill, b.fill, k) };
  if (apart < 1e-4) return { ...l, sun: from };
  if (apart <= MOVES) return { ...l, sun: from.clone().multiplyScalar(Math.sin((1 - k) * apart)).addScaledVector(to, Math.sin(k * apart)).normalize() };
  const own = k < 0.5 ? a : b, up = Math.abs(2 * k - 1), { rose } = own.night;
  return {
    ...l, sun: own.sun, colour: own.colour, strength: own.strength * up, glow: less(own.glow, up), shine: less(own.shine, up), glare: less(own.glare, up), greyGlow: less(own.greyGlow, up), mirrorSun: less(own.mirrorSun, up), disc: own.disc * up,
    night: { ...l.night, rose: less(rose, up) },
  };
}

/** The same light with the sun on another side. `towards`: any direction to that side; how high it stands comes from the state. */
export function facing(l: LightState, towards: Vector3): LightState {
  const flat = Math.hypot(towards.x, towards.z), out = Math.sqrt(Math.max(0, 1 - l.sun.y * l.sun.y)) / (flat || 1);
  return { ...l, sun: new Vector3(towards.x * out, l.sun.y, towards.z * out) };
}

/** What weather makes of any light. Most of it is a share of what there is under an open sky; the rest is as in `LightState`. */
export interface Weather {
  closed: number; disc: number; fine: number; shade: number;
  /** Shares. */ sees: number; strength: number; colour: Rgb; ambient: number; fill: number; exposure: number; air: Rgb; grey: Rgb; greyGlow: Rgb;
}
/** This light with this weather over it. */
export const under = (l: LightState, w: Weather): LightState => ({
  ...l, closed: Math.max(l.closed, w.closed), disc: w.disc, fine: Math.min(l.fine, w.fine), shade: l.shade * w.shade, sees: l.sees * w.sees, strength: l.strength * w.strength, colour: times(l.colour, w.colour),
  ambient: l.ambient * w.ambient, fill: l.fill * w.fill, exposure: l.exposure * w.exposure, air: times(l.air, w.air), grey: times(l.grey, w.grey), greyGlow: times(l.greyGlow, w.greyGlow),
});

/** A storm from 0 to 1, in stages. In between everything moves together; sight goes by shares, or it would close all at once. The sun is lost first, then the sky, and at last the sight. */
const STAGES: readonly (readonly [storm: number, Weather])[] = [
  [0, { closed: 0, sees: 1, strength: 1, colour: [1, 1, 1], fill: 1, ambient: 1, exposure: 1, air: [1, 1, 1], grey: [1, 1, 1], greyGlow: [1, 1, 1], disc: 0, fine: 1, shade: 1 }],
  [0.12, { closed: 0.06, sees: 0.667, strength: 0.973, colour: [1, 1, 1.025], fill: 1.05, ambient: 1, exposure: 1, air: [0.993, 0.996, 0.999], grey: [0.971, 0.983, 1], greyGlow: [1, 1, 1], disc: 0.2, fine: 1, shade: 1 }],
  [0.25, { closed: 0.5, sees: 0.3, strength: 0.622, colour: [0.965, 1.031, 1.214], fill: 1.25, ambient: 0.92, exposure: 0.96, air: [0.985, 0.992, 0.997], grey: [1.01, 1.006, 0.998], greyGlow: [1, 1, 1], disc: 1, fine: 1, shade: 0.85 }],
  [0.4, { closed: 0.86, sees: 0.133, strength: 0.284, colour: [0.871, 1.052, 1.484], fill: 1.45, ambient: 0.8, exposure: 0.9, air: [0.976, 0.988, 0.996], grey: [0.983, 0.968, 0.947], greyGlow: [0.61, 0.67, 0.68], disc: 0.8, fine: 1, shade: 0.62 }],
  [0.7, { closed: 1, sees: 0.06, strength: 0.0946, colour: [0.738, 1.052, 1.787], fill: 1.25, ambient: 0.72, exposure: 0.84, air: [0.958, 0.979, 0.993], grey: [0.897, 0.882, 0.863], greyGlow: [0.24, 0.29, 0.33], disc: 0.12, fine: 0.61, shade: 0.35 }],
  [1, { closed: 1, sees: 0.0367, strength: 0.0432, colour: [0.644, 0.99, 1.787], fill: 1.125, ambient: 0.68, exposure: 0.78, air: [0.939, 0.97, 0.99], grey: [0.724, 0.71, 0.698], greyGlow: [0.094, 0.103, 0.115], disc: 0, fine: 0.22, shade: 0.2 }],
];
export function stormy(storm: number): Weather {
  let n = 1; while (n < STAGES.length - 1 && storm > STAGES[n]![0]) n++;
  const [from, a] = STAGES[n - 1]!, [to, b] = STAGES[n]!, k = Math.min(1, Math.max(0, (storm - from) / (to - from)));
  return { ...(mixed(a as unknown as Part, b as unknown as Part, k) as unknown as Weather), sees: a.sees * (b.sees / a.sees) ** k };
}
/** Clouds that hide the sun while the air below them stays clear. */
export const CLOUDED: Weather = { ...stormy(0.4), closed: 1, disc: 0, sees: 0.6, shade: 0.45 };
