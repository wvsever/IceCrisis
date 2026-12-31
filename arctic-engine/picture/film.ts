/**
 * From light to the finished picture. Every material does this itself, at its very end: things you can see through, such as
 * spray and dust, then mix in the finished picture. Mixed as light, many thin white clouds do not add up to a thick one.
 *
 * On WebGPU there is one more pass after that (see picture.ts), for what needs the light of the whole picture. Materials then leave
 * their colours on the curve of the film, but not yet mixed and cut off as film does it. For white and grey that is the finished colour, so
 * spray, wakes and edges mix as before, and the pass can still read from it how much light there was.
 */
import type { Node, WebGPURenderer } from 'three/webgpu';
import { cameraPosition, emissive, Fn, length, mix, output, positionWorld, property } from 'three/tsl';
import { DAY, NOW } from '../sky/light.ts';
import { brightness, developed as developedBy, lightBehind } from '../tsl/film.ts';
import { filmFinish, skyShareOf } from '../tsl/finish.ts';
import { airAt, hidden, horizonLight, throughAir } from '../tsl/haze.ts';
import { passOf, shownBy } from '../tsl/last-pass.ts';

export { brightness };
export { asPass, PARTS, passOf, setPass, type Parts } from '../tsl/last-pass.ts';
type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
/** Where the sun stands by day. It is low, as it is all day here. A course can have its own light: `NOW.sun` is the sun that is there now. */
export const SUN = DAY.sun;
/** Share of the light that the air takes away in a metre at sea level, and how fast it clears with height. */
export const DENSITY = 0.0014, CLEARS = 0.009;

// The curves are in tsl/film.ts. Here they get the exposure of the light that is on now.
/** The light behind a colour that a material has left for the last pass. */
export const lightOf = (left: Vec3) => lightBehind(left, NOW.exposure);
/** What film makes of light (ACES film, sRGB). */
export const developed = (light: Vec3) => developedBy(light, NOW.exposure);
/** The colour that a material gives for this light. */
export const shownOf = (light: Vec3) => shownBy(light, NOW.exposure);
/** Light from the sky low over the horizon, `ahead` being how far you look towards the sun (-1 to 1). Far things fade into the same colour. */
export const horizon = (ahead: Float) => horizonLight(ahead, NOW.horizon, NOW.glow);
/** The air between the eye and a place: its light, and how much of it. Clear near by, thickest over the ice, thin around the summits. */
const air = () => {
  const way = positionWorld.sub(cameraPosition).toVar(), far = length(way).toVar();
  return { light: horizon(way.div(far).dot(NOW.sun)), part: hidden(far.mul(DENSITY).mul(airAt(positionWorld.y, 1 / CLEARS))) };
};
/** Haze over a finished colour that hides things far away. */
export const hazed = (shown: Vec3): Vec3 => { const { light, part } = air(); return mix(shown, shownOf(light), part); };

interface Making { material: { transparent: boolean }; renderer: WebGPURenderer }
/** How bright the light is that a surface gets from the sky and not from the sun. The lights of the scene note it, see picture.ts. */
export const skyShine = property('float', 'skyShine') as unknown as Float & { assign(v: Float): void };
/**
 * As the fog of a scene this finishes all its materials, except those with `fog: false`, which give finished colours themselves.
 * For the last pass, solid things say in their alpha which share of their light does not come from the sky: only the rest gets darker in a corner.
 * Spray that is mixed over them brings that back to 1 by itself.
 */
export const finished = () => (Fn as unknown as (f: (builder: Making) => Node) => () => Node<'vec4'>)(({ material, renderer }) => {
  const { light, part } = air(), of = output.rgb;
  return filmFinish(NOW.exposure, !!passOf(renderer))(throughAir({ light: of, skyShare: skyShareOf(of, skyShine.add(brightness(emissive))), opacity: output.a }, light, part), material.transparent);
})();
