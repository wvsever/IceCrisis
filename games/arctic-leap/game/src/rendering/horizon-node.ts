import type { Node } from 'three/webgpu';
import { float, vec2, vec3 } from 'three/tsl';
import { DAYLIGHT, underSky, type LightProfile, type Radiance } from './light';
import { atmosphericResponseNode } from './shaders/scattering';
import { HORIZON_RISE } from './sky';

/** What the sky shows just above the horizon in this direction: horizonRadiance of sky.ts. Land, icebergs, water and floes all
 * fade to it, so the air is bright and warm towards the sun and cool away from it. `view` points away from the camera. */
export function horizonNode(view: Node<'vec3'>, light: LightProfile): Node<'vec3'> {
  const { horizon, middle, zenith, glow } = light.sky, h = HORIZON_RISE, a = 1 - Math.exp(-h * 8), b = 1 - Math.exp(-h * 1.5);
  const clear = (i: 0 | 1 | 2) => (horizon[i] * (1 - a) + middle[i] * a) * (1 - b) + zenith[i] * b;
  const { x, y, z } = light.sun.direction, cosine = view.xz.normalize().dot(vec2(x, z)).add(h * y);
  const { molecular, aerosol } = atmosphericResponseNode(float(h), cosine);
  return vec3(clear(0), clear(1), clear(2)).mul(molecular).add(vec3(glow[0], glow[1], glow[2]).mul(aerosol));
}

/** Light of the sky on a shaded wall of ice by day. */
const DAY_SHADE = [0.24, 0.38, 0.58] as const;
/** The same under another sky. The night has its own, made for the eye. */
export function skyShade(light: LightProfile): Radiance {
  if (light.night) return underSky(light, ...DAY_SHADE);
  const share = (i: 0 | 1 | 2) => DAY_SHADE[i] * (light.sky.horizon[i] + light.sky.middle[i]) / (DAYLIGHT.sky.horizon[i] + DAYLIGHT.sky.middle[i]);
  return [share(0), share(1), share(2)];
}

/** What a level white surface sends up under this sun and sky, against daylight. */
export function whiteUnder(light: LightProfile, r: number, g: number, b: number): Radiance {
  if (light.night) return underSky(light, r, g, b);
  const level = ({ sun, sky }: LightProfile) => {
    const { color, intensity, direction } = sun, share = intensity * direction.y / Math.PI;
    return [color.r * share + sky.middle[0], color.g * share + sky.middle[1], color.b * share + sky.middle[2]] as const;
  };
  const here = level(light), day = level(DAYLIGHT);
  return [r * here[0] / day[0], g * here[1] / day[1], b * here[2] / day[2]];
}
