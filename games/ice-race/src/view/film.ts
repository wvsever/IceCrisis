/**
 * From light to the finished picture. Every material does this itself, at its very end: things you can see through, such as
 * spray and dust, then mix in the finished picture. Mixed as light, many thin white clouds do not add up to a thick one.
 * It also saves the renderer a copy of the whole picture.
 */
import { Vector3 } from 'three';
import type { Node } from 'three/webgpu';
import { acesFilmicToneMapping, cameraPosition, exp, float, Fn, length, max, mix, output, positionWorld, sRGBTransferOETF, vec3, vec4 } from 'three/tsl';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
const EXPOSURE = 0.95;
/** Where the sun stands. It is low, as it is all day here. */
export const SUN = new Vector3(-0.55, 0.42, -0.5).normalize();
/** Share of the light that the air takes away in a metre at sea level, and how fast it clears with height. */
const DENSITY = 0.0014, CLEARS = 0.009;

/** The colour in the finished picture that this light gives (ACES film, sRGB). */
export const shownOf = (light: Vec3) => sRGBTransferOETF(acesFilmicToneMapping(light, float(EXPOSURE)) as unknown as Vec3) as unknown as Vec3;
/** Light from the sky low over the horizon, `ahead` being how far you look towards the sun (-1 to 1). Far things fade into the same colour. */
export const horizon = (ahead: Float) => { const a = max(ahead, 0).toVar(), b = a.mul(a).toVar(); return vec3(0.38, 0.5, 0.64).add(vec3(0.56, 0.32, 0.1).mul(b.mul(b))) as Vec3; };
/** The air between the eye and a place: its light, and how much of it. Clear near by, thickest over the ice, thin around the summits. */
const air = () => {
  const way = positionWorld.sub(cameraPosition).toVar(), far = length(way).toVar(), depth = far.mul(DENSITY).mul(exp(max(positionWorld.y, 0).mul(-CLEARS)));
  return { light: horizon(way.div(far).dot(vec3(SUN.x, SUN.y, SUN.z)) as Float), part: exp(depth.mul(depth).negate()).oneMinus() };
};
/** Haze over a finished colour that hides things far away. */
export const hazed = (shown: Vec3) => { const { light, part } = air(); return mix(shown, shownOf(light), part) as Vec3; };
/** As the fog of a scene this finishes all its materials, except those with `fog: false`, which give finished colours themselves. */
export const finished = () => Fn(() => { const { light, part } = air(); return vec4(shownOf(mix(output.rgb, light, part) as Vec3), output.a); })();
