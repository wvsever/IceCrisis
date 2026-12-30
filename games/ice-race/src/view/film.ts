/** From light to the finished picture and back. */
import { Color, Matrix3, SRGBColorSpace } from 'three';
import type { Node } from 'three/webgpu';
import { acesFilmicToneMapping, densityFogFactor, dot, float, Fn, mix, output, select, sqrt, sRGBTransferEOTF, sRGBTransferOETF, toneMappingExposure, vec3, vec4 } from 'three/tsl';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;

// The renderer adds up all light first and then makes the picture of it (ACES film, sRGB). Colours that
// are meant for the finished picture go through the same steps backwards.
const FILM_IN = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777).invert();
const FILM_OUT = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();
const times = ({ elements: e }: Matrix3, v: Vec3) => vec3(dot(vec3(e[0]!, e[3]!, e[6]!), v), dot(vec3(e[1]!, e[4]!, e[7]!), v), dot(vec3(e[2]!, e[5]!, e[8]!), v));
/** The ACES curve backwards: the root of a quadratic. */
const uncurve = (v: Vec3) => {
  const a = v.mul(-0.983729).add(1), b = v.mul(-0.432951).add(0.0245786), c = v.mul(-0.238081).sub(0.000090537);
  return sqrt(b.mul(b).sub(a.mul(c).mul(4))).sub(b).div(a.mul(2)).mul(float(0.6).div(toneMappingExposure as unknown as Float));
};
/** From sRGB to light. */
const linear = (v: Vec3) => sRGBTransferEOTF(v) as unknown as Vec3;
/** The light that gives this colour in the finished picture. */
export const lightOf = (shown: Vec3) => times(FILM_IN, uncurve(times(FILM_OUT, linear(shown)).clamp(0, 1) as Vec3));
/** The same for shades of grey. */
export const lightOfGrey = (shown: Vec3) => uncurve(linear(shown));
/** The colour in the finished picture that this light gives. */
const shownOf = (light: Vec3) => sRGBTransferOETF(acesFilmicToneMapping(light, toneMappingExposure as unknown as Float) as unknown as Vec3) as unknown as Vec3;

/** Haze that hides things far away. It is mixed in the finished picture: mixed as light it would wash out dark rock. */
export const distanceFog = (colour: number, density: number) => {
  const { r, g, b } = new Color(colour).getRGB(new Color(), SRGBColorSpace);
  return Fn(() => {
    const much = densityFogFactor(float(density)).toVar() as unknown as Float;
    // Close by there is none, and glints keep all of their light.
    return vec4(select(much.lessThan(0.002), output.rgb, lightOf(mix(shownOf(output.rgb as Vec3), vec3(r, g, b), much) as Vec3)), output.a);
  })();
};
