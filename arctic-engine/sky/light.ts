/** The light that is on now, for the materials. One world is drawn at a time, so all of them read the same values. */
import { Vector3 } from 'three';
import type { Node } from 'three/webgpu';
import { shared } from '../tsl/uniforms.ts';
import type { LightState } from './state.ts';
import { DAY } from './states.ts';

export type { LightState as Light, LightState, Rgb } from './state.ts';
export { DAY } from './states.ts';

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
