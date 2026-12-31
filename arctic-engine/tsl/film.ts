/**
 * From light to a picture, and back. `light` is linear light in the working colour space, `exposure` how much of it the film takes in.
 * What comes out is ready for the screen (sRGB). Nothing here keeps a value: the exposure is passed in.
 */
import type { Node } from 'three/webgpu';
import { acesFilmicToneMapping, dot, property, sqrt, sRGBTransferEOTF, sRGBTransferOETF, vec3 } from 'three/tsl';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
/** The types of three.js do not say that these give three numbers back. */
const encoded = sRGBTransferOETF as unknown as (light: Vec3) => Vec3, linear = sRGBTransferEOTF as unknown as (shown: Vec3) => Vec3, aces = acesFilmicToneMapping as unknown as (light: Vec3, exposure: Float) => Vec3;
/** three.js brightens the light by this before its ACES curve, so the two curves here do it too. */
const ACES = 0.6;

/** How bright the light is that a surface gets from the sky and not from the sun. The lights of a scene note it (see `picture/picture.ts`), and a material may leave part of it out of the last pass. */
export const skyShine = property('float', 'skyShine') as unknown as Float & { assign(v: Float): void };
/** How bright a colour is to the eye. */
export const brightness = (light: Vec3): Float => dot(light, vec3(0.2126, 0.7152, 0.0722));

/** The curve of ACES film for each colour alone, and the way back from it. */
export const filmCurve = (v: Vec3): Vec3 => v.mul(v.add(0.0245786)).sub(0.000090537).div(v.mul(v.mul(0.983729).add(0.432951)).add(0.238081));
export function filmCurveBack(shown: Vec3): Vec3 {
  const a = shown.mul(-0.983729).add(1).toVar(), b = shown.mul(-0.432951).add(0.0245786).toVar(), c = shown.mul(0.238081).add(0.000090537);
  return sqrt(b.mul(b).add(a.mul(c).mul(4))).sub(b).div(a.mul(2));
}

/** The finished picture of this light, as film mixes and cuts it off (ACES, sRGB). For when no last pass follows. */
export const developed = (light: Vec3, exposure: Float): Vec3 => encoded(aces(light, exposure));

/** On the curve of the film, but its colours not yet mixed. White and grey are finished; a last pass does the rest, and can read from it how much light there was. */
export const exposed = (light: Vec3, exposure: Float): Vec3 => encoded(filmCurve(light.max(0).mul(exposure.div(ACES))).clamp(0, 1));

/** The light behind what `exposed` gave. White comes back as about 16 times as bright as paper in the sun. */
export const lightBehind = (shown: Vec3, exposure: Float): Vec3 => filmCurveBack(linear(shown.min(1))).mul(exposure.reciprocal().mul(ACES));
