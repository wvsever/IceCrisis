import { Color, SRGBColorSpace } from 'three';
import { densityFogFactor, Fn, mix, output, uniform, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { shownOf } from '../../ice-race/src/view/film.ts';

/** How thick the air is: 0.002 on a clear day, 0.02 in a storm. Hazards nearby stay visible in both. */
export const haze = uniform(0.0024);
/** The haze of a calm day. Real land kilometres away needs clearer air than a few icebergs. */
export const AIR = { ordinary: 0.0022, wide: 0.00009 };
const { r, g, b } = new Color(0xb9cad6).getRGB(new Color(), SRGBColorSpace);
export const hazeColor = vec3(r, g, b);
/** Haze over a finished colour. */
export const hazed = (shown: Node<'vec3'>) => mix(shown, hazeColor, densityFogFactor(haze as unknown as Node<'float'>) as unknown as Node<'float'>) as unknown as Node<'vec3'>;
/** As the fog of a scene this turns the light of every material into the finished picture, as in Ice Race. */
export const finished = () => Fn(() => vec4(hazed(shownOf(output.rgb as Node<'vec3'>)), output.a))();
