import { Color, NormalBlending, Vector3 } from 'three';
import { cameraPosition, dot, emissive, exp, float, Fn, length, max, mix, output, positionWorld, pow, select, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { brightness, horizon, passOf, shownOf, skyShine } from '../../../arctic-engine/picture/film.ts';

type F = Node<'float'>; type V3 = Node<'vec3'>;
/** How thick the air is over the ice: about 1.5 divided by the metres you can see. Hazards nearby stay visible in every weather. */
export const haze = uniform(0.0015);
/** What the weather makes of the picture (see weather.ts): how closed the clouds are from 0 to 1, how much light the film takes in, and the grey of a closed sky with the glow of the sun in it. */
export const closed = uniform(0), exposure = uniform(1), grey = uniform(new Color(0.7, 0.76, 0.8)), glow = uniform(new Color(0.1, 0.09, 0.06));
/** Where the sun stands. The two games have it in other places. */
export const toSun = uniform(new Vector3(0, 1, 0));

/** The finished colour of far air when you look this way. Sky, haze and what fades into it all take it from here, so nothing is cut out against the sky. */
export const hazeToward = (way: V3) => Fn(() => {
  const ahead = dot(way, toSun as unknown as V3).toVar(), s = max(ahead, 0).toVar(), wide = s.mul(s).toVar();
  // On a clear day the same light as the sky of Ice Race has over the horizon.
  const clear = shownOf(horizon(ahead as unknown as F).add(vec3(0.95, 0.72, 0.48).mul(pow(s, 9).mul(0.2))) as unknown as V3);
  return mix(clear, vec3(grey as unknown as V3).add(vec3(glow as unknown as V3).mul(wide.mul(wide).mul(0.6).add(pow(s, 14).mul(0.4)))), closed as unknown as F);
})() as unknown as V3;
/**
 * Share of a place that the air hides. The first metres stay clear and it then closes quickly, more so in a storm: that is
 * kinder to a player than real fog, which would already grey the edges of the ice at his feet. It lies on the ice and thins out upwards.
 */
export const hazeAt = (place: V3) => Fn(() => {
  const way = place.sub(cameraPosition).toVar(), a = max(cameraPosition.y, 0).toVar(), b = max(place.y, 0).toVar(), rise = b.sub(a).toVar(), high = 11;
  const low = select(rise.abs().lessThan(0.05), exp(a.div(-high)), exp(a.div(-high)).sub(exp(b.div(-high))).mul(high).div(rise));
  return exp(pow(length(way).mul(haze).mul(low.mul(0.5).add(0.6)), closed.add(2)).negate()).oneMinus();
})() as unknown as F;
/** How much of the dark and light of a closed sky can be told apart. */
export const fine = uniform(0);
/** What a closed sky keeps of the light of the haze, `up` being 0 at the horizon and 1 overhead, and `thick` how thick the cloud is there. */
export const ceiling = (up: F, thick: F) => mix(1, mix(1.05, 0.86, thick), up.mul(fine)).mul(up.mul(-0.07).add(1)) as unknown as F;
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
  if (passOf(renderer) && !transparent && !alphaToCoverage && blending === NormalBlending) alpha = skyShine.add(brightness(emissive as unknown as V3)).div(brightness(of).add(1e-4)).clamp(0, 1).mul(hazeAt(positionWorld as unknown as V3).oneMinus()).mul(0.72).oneMinus() as F;
  return vec4(hazed(shownOf(of.mul(exposure) as unknown as Node<'vec3'>)), alpha);
})();
