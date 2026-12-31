/** The weather of the games on foot: how far you see, how the sun and the sky shine, how closed the clouds are. All of it follows from the storm, 0 to 1, over any time of day. */
import { Color, type DirectionalLight, type HemisphereLight, type Mesh, type Scene, type Texture } from 'three';
import { mix, pmremTexture } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { shownOf } from '../../../arctic-engine/picture/film.ts';
import { closingSky } from '../../../arctic-engine/sky/closing.ts';
import { NOW, useLight } from '../../../arctic-engine/sky/light.ts';
import { stormy, under, type LightState, type Rgb } from '../../../arctic-engine/sky/state.ts';
import { DAY } from '../../../arctic-engine/sky/states.ts';
import { NOISE } from '../../../arctic-engine/tsl/noise.ts';
import { haze, hazeToward } from './finish.ts';
import { blow, windGone, windWay } from './wind.ts';

type V2 = Node<'vec2'>; type V3 = Node<'vec3'>;
/** A clear day in these games. */
export const CLEAR: LightState = { ...DAY, colour: new Color(0xffddb0).toArray() as unknown as Rgb, strength: 3.7, ambient: 1, air: [0.99, 0.99, 0.99] };

/** The light around everything, from the open sky on a clear day and the same grey from all sides in a storm. */
export const around = (sky: Texture) => mix(pmremTexture(sky) as unknown as V3, NOW.cover, NOW.closed.mul(0.92)) as unknown as Node;
/** Cloud that closes in over the sky. */
export const veil = (): Mesh => closingSky({ noise: NOISE, drift: windWay.mul(windGone.mul(0.00035)) as unknown as V2, haze: hazeToward, shown: shownOf });

/** Real land kilometres away needs clearer air on a calm day. */
export const sight = { land: false };
/** Sets everything to this light with a storm from 0 to 1 over it. */
export function setWeather(seconds: number, storm: number, light: LightState, scene: Scene, sun: DirectionalLight, fill: HemisphereLight) {
  const l = under(light, stormy(storm)); blow(seconds, storm); useLight(l);
  // At the distance that you see, a twentieth is left.
  haze.value = 3 ** (1 / (2 + l.closed)) / (l.sees * Math.exp(sight.land ? 2.8 * Math.max(0, 1 - storm / 0.4) : 0));
  sun.color.setRGB(...l.colour); sun.intensity = l.strength; sun.shadow.intensity = l.shade; sun.shadow.radius = 1 + (1 - l.shade) * 4;
  fill.intensity = l.fill; scene.environmentIntensity = l.ambient;
}
