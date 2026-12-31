/**
 * From light to the finished picture. Every material does this itself, at its very end: things you can see through, such as
 * spray and dust, then mix in the finished picture. Mixed as light, many thin white clouds do not add up to a thick one.
 *
 * On WebGPU there is one more pass after that (see picture.ts), for what needs the light of the whole picture. Materials then leave
 * their colours on the curve of the film, but not yet mixed and cut off as film does it. For white and grey that is the finished colour, so
 * spray, wakes and edges mix as before, and the pass can still read from it how much light there was.
 */
import type { Node, WebGPURenderer } from 'three/webgpu';
import { acesFilmicToneMapping, cameraPosition, dot, emissive, exp, float, Fn, length, max, min, mix, output, positionWorld, property, sqrt, sRGBTransferEOTF, sRGBTransferOETF, vec3, vec4 } from 'three/tsl';
import { DAY, NOW } from '../sky/light.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
/** Parts of the last pass that can be left out, each on its own. */
export const PARTS = ['contact', 'rays', 'glare', 'grade'] as const;
export type Parts = Readonly<Record<(typeof PARTS)[number], boolean>>;
const passes = new WeakMap<object, Parts>();
/** Only for the last pass itself: from now on the materials that this renderer draws leave their light for it, or no longer do. */
export function setPass(renderer: WebGPURenderer, parts: Parts | null) { if (parts) passes.set(renderer, parts); else passes.delete(renderer); }
/** What the last pass of this renderer does. Null when it has none, and materials develop their own colour. */
export const passOf = (renderer: WebGPURenderer): Parts | null => passes.get(renderer) ?? null;
/**
 * One of two ways to work something out, chosen when a renderer makes the program: by then it is known whether it has a last pass. So a material may be made
 * before the pass is, and two renderers on one page do not get in each other's way.
 */
export const asPass = <N extends Node>(choose: (parts: Parts | null) => N) => (Fn as unknown as (f: (builder: { renderer: WebGPURenderer }) => Node) => () => N)((builder) => choose(passOf(builder.renderer)))();
/** Where the sun stands by day. It is low, as it is all day here. A course can have its own light: `NOW.sun` is the sun that is there now. */
export const SUN = DAY.sun;
/** Share of the light that the air takes away in a metre at sea level, and how fast it clears with height. */
export const DENSITY = 0.0014, CLEARS = 0.009;

/** The curve of the ACES film for each colour alone, and the way back from it. */
const curve = (v: Vec3) => v.mul(v.add(0.0245786)).sub(0.000090537).div(v.mul(v.mul(0.983729).add(0.432951)).add(0.238081)) as Vec3;
const back = (y: Vec3) => { const a = y.mul(-0.983729).add(1).toVar(), b = y.mul(-0.432951).add(0.0245786).toVar(), c = y.mul(0.238081).add(0.000090537); return sqrt(b.mul(b).add(a.mul(c).mul(4))).sub(b).div(a.mul(2)) as Vec3; };
/** The light behind a colour that a material has left for the last pass. White is about 16 times as bright as a sheet of paper in the sun. */
export const lightOf = (left: Vec3) => back((sRGBTransferEOTF as unknown as (c: Vec3) => Vec3)(min(left, 1) as Vec3)).mul(float(0.6).div(NOW.exposure)) as Vec3;
/** What film makes of light (ACES film, sRGB). */
export const developed = (light: Vec3) => sRGBTransferOETF(acesFilmicToneMapping(light, NOW.exposure) as unknown as Vec3) as unknown as Vec3;

/** The colour that a material gives for this light. */
export const shownOf = (light: Vec3) => asPass((pass) => (pass ? sRGBTransferOETF(curve(max(light, 0).mul(NOW.exposure.div(0.6)) as Vec3).clamp(0, 1) as Vec3) as unknown as Vec3 : developed(light)));
/** Light from the sky low over the horizon, `ahead` being how far you look towards the sun (-1 to 1). Far things fade into the same colour. */
export const horizon = (ahead: Float) => { const a = max(ahead, 0).toVar(), b = a.mul(a).toVar(); return NOW.horizon.add(NOW.glow.mul(b.mul(b))) as Vec3; };
/** The air between the eye and a place: its light, and how much of it. Clear near by, thickest over the ice, thin around the summits. */
const air = () => {
  const way = positionWorld.sub(cameraPosition).toVar(), far = length(way).toVar(), depth = far.mul(DENSITY).mul(exp(max(positionWorld.y, 0).mul(-CLEARS)));
  return { light: horizon(way.div(far).dot(NOW.sun) as Float), part: exp(depth.mul(depth).negate()).oneMinus() };
};
/** Haze over a finished colour that hides things far away. */
export const hazed = (shown: Vec3) => { const { light, part } = air(); return mix(shown, shownOf(light), part) as Vec3; };

interface Making { material: { transparent: boolean }; renderer: WebGPURenderer }
const WEIGHT = vec3(0.2126, 0.7152, 0.0722);
export const brightness = (c: Vec3) => dot(c, WEIGHT) as unknown as Float;
/** How bright the light is that a surface gets from the sky and not from the sun. The lights of the scene note it, see picture.ts. */
export const skyShine = property('float', 'skyShine') as unknown as Float & { assign(v: Float): void };
/**
 * As the fog of a scene this finishes all its materials, except those with `fog: false`, which give finished colours themselves.
 * For the last pass, solid things say in their alpha which share of their light does not come from the sky: only the rest gets darker in a corner.
 * Spray that is mixed over them brings that back to 1 by itself.
 */
export const finished = () => (Fn as unknown as (f: (builder: Making) => Node) => () => Node<'vec4'>)((builder) => {
  const { light, part } = air(), of = output.rgb as unknown as Vec3; let alpha = output.a as unknown as Float;
  if (passOf(builder.renderer) && !builder.material.transparent) alpha = skyShine.add(brightness(emissive as unknown as Vec3)).div(brightness(of).add(1e-4)).clamp(0, 1).mul(part.oneMinus()).oneMinus() as Float;
  return vec4(shownOf(mix(of, light, part) as Vec3), alpha);
})();
