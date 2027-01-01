/** What a game can pass to a material as its `Finish`: see contracts/light.ts and decision 0005. */
import type { Node } from 'three/webgpu';
import { vec4 } from 'three/tsl';
import type { Finish } from '../contracts/light.ts';
import { brightness, developed, exposed } from './film.ts';
import { withoutSteps } from './last-pass.ts';

type Float = Node<'float'>;

/** Which share of the light of a surface comes from the sky, given how bright that part is. Light of its own counts with the sky, as no other thing can shade it. */
export const skyShareOf = (light: Node<'vec3'>, sky: Float): Float => sky.div(brightness(light).add(1e-4)).clamp(0, 1);

/** For a picture that takes linear light and develops all of it at the end. */
export const linearFinish: Finish = ({ light, opacity }) => vec4(light, opacity);

/**
 * For a picture in which every material develops its own light, so that spray and haze mix as finished colours.
 * `lastPass`: whether one follows. Solid things then say in their alpha which share of their light does not come from the sky: a last pass may darken only the rest, where things touch.
 */
export const filmFinish = (exposure: Float, lastPass: boolean): Finish => ({ light, skyShare, opacity }, transparent) => (
  lastPass ? vec4(withoutSteps(exposed(light, exposure)), transparent ? opacity : skyShare.oneMinus()) : vec4(developed(light, exposure), opacity)
);
