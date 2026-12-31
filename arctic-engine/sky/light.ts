/** The light of a course: where the sun stands, and the colours of the sky and the air. One course is drawn at a time, so all materials read the same values. */
import { Vector3 } from 'three';
import type { Node, WebGPURenderer } from 'three/webgpu';
import type { Aurora } from './aurora.ts';
import { shared } from '../tsl/uniforms.ts';

export type Rgb = readonly [number, number, number];
export interface Light {
  /** The direction to the sun, one long. */ sun: Vector3;
  /** Its colour, and how strong it is as a lamp. */ colour: number; strength: number;
  /** The sky low over the horizon, and what is added to it towards the sun. The far air has the same colours. */ horizon: Rgb; glow: Rgb;
  /** The sky higher up, and straight above. */ high: Rgb; top: Rgb;
  /** The wide shine around the sun, and the glare of its disc. */ shine: Rgb; glare: Rgb;
  /** Clouds in their own shade, and in the sun. */ dim: Rgb; lit: Rgb;
  /** What comes back from snow and water below. */ below: Rgb;
  /** How strong the light of the sky is on everything. */ ambient: number;
  /** How much light the film needs. */ exposure: number;
  /** Colour of spray, snow and dust in the finished picture, as a share of what they have by day. */ air: Rgb;
  /** Light that ice lets through, as a share of what it is by day. */ through: number;
  /** The sun and the sky on the coarse shapes that are seen in the water. */ mirrorSun: Rgb; mirrorSky: Rgb;
  /** What only a sky at dusk has. Without it none of this is in the program of the sky. */
  night?: Night;
}
export interface Night {
  /** Added between the glow and the dark sky, on the side of the sun. */ rose: Rgb;
  /** On the other side: the last light on the air, and below it the shadow of the earth. */ belt: Rgb; shade: Rgb;
  /** How bright the stars are. */ stars: number;
  /** Northern lights. */ veil?(renderer: WebGPURenderer): Aurora;
}

/** The low sun that stands there all day. */
export const DAY: Light = {
  sun: new Vector3(-0.55, 0.42, -0.5).normalize(), colour: 0xffe3c0, strength: 4.3, horizon: [0.38, 0.5, 0.64], glow: [0.56, 0.32, 0.1], high: [0.17, 0.335, 0.56], top: [0.05, 0.135, 0.31],
  shine: [0.19, 0.144, 0.096], glare: [1, 0.86, 0.68], dim: [0.25, 0.32, 0.43], lit: [1.06, 0.94, 0.82], below: [0.42, 0.44, 0.48], ambient: 1.15, exposure: 0.95, air: [1, 1, 1], through: 1,
  mirrorSun: [1.3, 1.05, 0.72], mirrorSky: [0.78, 0.95, 1.2],
};

const NAMES = ['horizon', 'glow', 'high', 'top', 'shine', 'glare', 'dim', 'lit', 'below', 'air'] as const;
type Colours = { [K in (typeof NAMES)[number]]: Node<'vec3'> };
const colours = Object.fromEntries(NAMES.map((n) => [n, shared(new Vector3(...DAY[n]))])) as unknown as Record<(typeof NAMES)[number], { value: Vector3 }>, exposure = shared(DAY.exposure), through = shared(DAY.through), sun = shared(DAY.sun.clone());
/** The light that is on now, for the materials. */
export const NOW = { ...(colours as unknown as Colours), sun: sun as unknown as Node<'vec3'>, exposure: exposure as unknown as Node<'float'>, through: through as unknown as Node<'float'> };

/** Turns this light on. Whoever draws a course does so first. */
export function useLight(l: Light) { for (const n of NAMES) colours[n].value.set(...l[n]); sun.value.copy(l.sun); exposure.value = l.exposure; through.value = l.through; }
