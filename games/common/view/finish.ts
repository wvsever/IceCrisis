import { NormalBlending } from 'three';
import { cameraPosition, dot, emissive, float, Fn, length, max, mix, output, positionWorld, pow, smoothstep, uniform, vec4 } from 'three/tsl';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { brightness, horizon, passOf, shownOf, skyShine } from '../../../arctic-engine/picture/film.ts';
import { ceiling, closedSky } from '../../../arctic-engine/sky/closing.ts';
import { NOW } from '../../../arctic-engine/sky/light.ts';
import { skyShareOf } from '../../../arctic-engine/tsl/finish.ts';
import { airBetween, hidden } from '../../../arctic-engine/tsl/haze.ts';

type F = Node<'float'>; type V3 = Node<'vec3'>;
/** How thick the air is over the ice: about 1.5 divided by the metres you can see. Hazards nearby stay visible in every weather. */
export const haze = uniform(0.0015);
/** How closed the clouds are from 0 to 1, and where the sun stands. */
export const closed = NOW.closed, toSun = NOW.sun;
/** The finished colour of a closed sky, away from the sun. */
export const grey = Fn(() => shownOf(NOW.grey))() as unknown as V3;

/** The finished colour of far air when you look this way. Sky, haze and what fades into it all take it from here, so nothing is cut out against the sky. */
export const hazeToward = (way: V3) => Fn(() => {
  const ahead = dot(way, toSun).toVar(), s = max(ahead, 0).toVar();
  // On a clear day the same light as the sky of Ice Race has over the horizon.
  const clear = shownOf(horizon(ahead as unknown as F).add(NOW.shine.mul(pow(s, 9))) as unknown as V3);
  return mix(clear, shownOf(closedSky(way)), closed);
})() as unknown as V3;
/**
 * Share of a place that the air hides. The first metres stay clear and it then closes quickly, more so in a storm: that is
 * kinder to a player than real fog, which would already grey the edges of the ice at his feet. It lies on the ice and thins out upwards.
 */
export const hazeAt = (place: V3) => Fn(() => {
  const thick = airBetween(cameraPosition.y, place.y, 11).mul(0.5).add(0.6);
  return hidden(length(place.sub(cameraPosition)).mul(haze).mul(thick), closed.add(2));
})() as unknown as F;
/** High things such as mountains fade into the sky behind them, which is darker up there under a closed sky. */
export const hazeColor = Fn(() => {
  const way = positionWorld.sub(cameraPosition).normalize().toVar(), up = smoothstep(0.03, 0.55, way.y).mul(closed).toVar();
  return hazeToward(way as unknown as V3).mul(ceiling(up as unknown as F, float(0.5) as unknown as F));
})() as unknown as V3;
/** Haze over a finished colour. */
export const hazed = (shown: Node<'vec3'>) => mix(shown, hazeColor, hazeAt(positionWorld as unknown as V3)) as unknown as Node<'vec3'>;
interface Making { material: { transparent: boolean; blending: number; alphaToCoverage: boolean }; renderer: WebGPURenderer }
/**
 * As the fog of a scene this turns the light of every material into the finished picture, as in Ice Race. Where its last pass is there (see picture.ts),
 * solid things say in their alpha which share of their light does not come from the sky, so only the rest gets darker in a corner.
 * Snow throws light back from all around, also under a belly, so a part of it always stays.
 * Hair and the marks in the snow need their own alpha to be drawn.
 */
export const finished = () => (Fn as unknown as (f: (builder: Making) => Node) => () => Node<'vec4'>)(({ material: { transparent, blending, alphaToCoverage }, renderer }) => {
  const of = output.rgb.clamp(0, 500) as unknown as V3; let alpha = output.a as unknown as F;
  if (passOf(renderer) && !transparent && !alphaToCoverage && blending === NormalBlending) alpha = skyShareOf(of, skyShine.add(brightness(emissive))).mul(hazeAt(positionWorld as unknown as V3).oneMinus()).mul(0.72).oneMinus() as F;
  return vec4(hazed(shownOf(of)), alpha);
})();
