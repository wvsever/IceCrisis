/** The weather of the games on foot: how far you see, how the sun and the sky shine, how closed the clouds are. All of it follows from the storm, 0 to 1, over any time of day. */
import { Color, type DirectionalLight, type HemisphereLight, type Mesh, type Scene, type Texture } from 'three';
import { cameraPosition, Fn, mix, pmremTexture, positionWorld } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { shownOf } from '../picture/film.ts';
import { closingSky, skyBehind } from '../sky/closing.ts';
import { NOW, useLight } from '../sky/light.ts';
import { stormy, under, type LightState, type Rgb } from '../sky/state.ts';
import { DAY } from '../sky/states.ts';
import { NOISE } from '../tsl/noise.ts';
import { haze, hazeToward } from './finish.ts';
import { blow, windGone, windWay } from './wind.ts';

type V2 = Node<'vec2'>; type V3 = Node<'vec3'>;
/** A clear day in these games. */
export const CLEAR: LightState = { ...DAY, colour: new Color(0xffddb0).toArray() as unknown as Rgb, strength: 3.7, ambient: 1, air: [0.99, 0.99, 0.99] };

/** The light around everything, from the open sky on a clear day and the same grey from all sides in a storm. */
export const around = (sky: Texture) => mix(pmremTexture(sky) as unknown as V3, NOW.cover, NOW.closed.mul(0.92)) as unknown as Node;
const over = { noise: NOISE, drift: windWay.mul(windGone.mul(0.00035)) as unknown as V2, haze: hazeToward };
/** Cloud that closes in over the sky. */
export const veil = (): Mesh => closingSky({ ...over, shown: shownOf });
/** The finished colour of far air over this place, with that cloud behind it. For mountains, which reach up into it. */
export const airBehind = Fn(() => skyBehind(over, positionWorld.sub(cameraPosition).normalize().toVar() as unknown as V3))() as unknown as V3;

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
