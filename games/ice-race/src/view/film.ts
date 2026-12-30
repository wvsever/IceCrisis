/**
 * From light to the finished picture. Every material does this itself, at its very end: things you can see through, such as
 * spray and dust, then mix in the finished picture. Mixed as light, many thin white clouds do not add up to a thick one.
 * It also saves the renderer a copy of the whole picture.
 */
import { Color, SRGBColorSpace } from 'three';
import type { Node } from 'three/webgpu';
import { acesFilmicToneMapping, densityFogFactor, float, Fn, mix, output, sRGBTransferOETF, vec3, vec4 } from 'three/tsl';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
// Slightly stronger cool aerial perspective; the nearby racing channel remains clear.
const EXPOSURE = 0.95, HAZE = 0xb4c8d6, DENSITY = 0.00235;

/** The colour in the finished picture that this light gives (ACES film, sRGB). */
export const shownOf = (light: Vec3) => sRGBTransferOETF(acesFilmicToneMapping(light, float(EXPOSURE)) as unknown as Vec3) as unknown as Vec3;
/** Haze over a finished colour that hides things far away. */
export const hazed = (shown: Vec3) => {
  const { r, g, b } = new Color(HAZE).getRGB(new Color(), SRGBColorSpace);
  return mix(shown, vec3(r, g, b), densityFogFactor(float(DENSITY)) as unknown as Float) as unknown as Vec3;
};
/** As the fog of a scene this finishes all its materials, except those with `fog: false`, which give finished colours themselves. */
export const finished = () => Fn(() => vec4(hazed(shownOf(output.rgb as Vec3)), output.a))();
