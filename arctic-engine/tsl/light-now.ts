/** The light that is on now, for the materials. One world is drawn at a time, so all of them read the same values. */
import { Color, Vector3 } from 'three';
import type { Node } from 'three/webgpu';
import type { LightState, Rgb } from '../contracts/light-state.ts';
import { shared } from './uniforms.ts';

const of = (hex: number) => new Color(hex).toArray() as unknown as Rgb;
/** The low sun that stands there all day. Everything starts with it; the other times of day are in `sky/states.ts`. */
export const DAY: LightState = {
  sun: new Vector3(-0.55, 0.42, -0.5).normalize(), colour: of(0xffe3c0), strength: 4.3, shade: 1, horizon: [0.38, 0.5, 0.64], glow: [0.56, 0.32, 0.1], high: [0.17, 0.335, 0.56], top: [0.05, 0.135, 0.31],
  shine: [0.19, 0.144, 0.096], glare: [1, 0.86, 0.68], dim: [0.25, 0.32, 0.43], lit: [1.06, 0.94, 0.82], below: [0.42, 0.44, 0.48], ambient: 1.15, fill: 0.4, exposure: 0.95, air: [1, 1, 1], through: 1,
  mirrorSun: [1.3, 1.05, 0.72], mirrorSky: [0.78, 0.95, 1.2],
  sees: 1500, closed: 0, disc: 0, fine: 1, grey: [0.409, 0.527, 0.655], greyGlow: [1.5, 1.8, 1.9], cover: [0.43, 0.505, 0.58],
  night: { much: 0, rose: [0, 0, 0], belt: [0, 0, 0], shade: [0.03, 0.037, 0.075], stars: 0, aurora: 0 },
};

const COLOURS = ['horizon', 'glow', 'high', 'top', 'shine', 'glare', 'dim', 'lit', 'below', 'air', 'grey', 'greyGlow', 'cover'] as const, NUMBERS = ['exposure', 'through', 'closed', 'disc', 'fine', 'sees'] as const;
const NIGHT_COLOURS = ['rose', 'belt', 'shade'] as const, NIGHT_NUMBERS = ['much', 'stars', 'aurora'] as const;
type Held<K extends string, V> = Record<K, { value: V }>; type Nodes<K extends string, T extends string> = Record<K, Node<T>>;
const held = <K extends string, V>(names: readonly K[], start: (name: K) => V) => Object.fromEntries(names.map((n) => [n, (shared as (v: V) => unknown)(start(n))])) as unknown as Held<K, V>;
const colours = held(COLOURS, (n) => new Vector3(...DAY[n])), numbers = held(NUMBERS, (n) => DAY[n]), dark = held(NIGHT_COLOURS, (n) => new Vector3(...DAY.night[n])), stars = held(NIGHT_NUMBERS, (n) => DAY.night[n]), sun = shared(DAY.sun.clone());
export const NOW = {
  ...(colours as unknown as Nodes<(typeof COLOURS)[number], 'vec3'>), ...(numbers as unknown as Nodes<(typeof NUMBERS)[number], 'float'>), sun: sun as unknown as Node<'vec3'>,
  night: { ...(dark as unknown as Nodes<(typeof NIGHT_COLOURS)[number], 'vec3'>), ...(stars as unknown as Nodes<(typeof NIGHT_NUMBERS)[number], 'float'>) },
};

/** The light of the sky on things, as a share of what it is by day. For colours that were chosen by day, such as the light that comes out of water. */
export const DAYLIGHT = NOW.cover.div(new Vector3(...DAY.cover) as unknown as Node<'vec3'>) as Node<'vec3'>;

/** Turns this light on. Whoever draws a world does so first. */
export function useLight(l: LightState) {
  for (const n of COLOURS) colours[n].value.set(...l[n]); for (const n of NUMBERS) numbers[n].value = l[n]; sun.value.copy(l.sun);
  for (const n of NIGHT_COLOURS) dark[n].value.set(...l.night[n]); for (const n of NIGHT_NUMBERS) stars[n].value = l.night[n];
}
