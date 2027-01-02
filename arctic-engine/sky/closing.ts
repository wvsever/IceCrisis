/** Cloud that closes in over the sky when the weather does: thin milk before the sun first, then a ceiling, at last nothing but haze. All of it follows from the light that is on. */
import { BackSide, Mesh, SphereGeometry, type Texture } from 'three';
import { dot, float, Fn, interleavedGradientNoise, max, mix, normalize, positionLocal, pow, screenCoordinate, smoothstep, texture, vec2, vec4 } from 'three/tsl';
import { NodeMaterial, type Node } from 'three/webgpu';
import { NOW } from './light.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;

/** The light of a closed sky when you look this way, low over the horizon: grey, and brighter where the sun is behind it. */
export const closedSky = (way: Vec3): Vec3 => {
  const s = max(dot(way, NOW.sun), 0).toVar(), wide = s.mul(s).toVar(); return NOW.grey.add(NOW.greyGlow.mul(wide.mul(wide).mul(0.6).add(pow(s, 14).mul(0.4)))) as Vec3;
};
/** What a closed sky keeps of that, `up` being 0 at the horizon and 1 overhead, and `thick` how thick the cloud is there. For finished colours. */
export const ceiling = (up: Float, thick: Float): Float => mix(1, mix(1.05, 0.86, thick), up.mul(NOW.fine)).mul(up.mul(-0.07).add(1)) as Float;

/** The cloud in a direction, `n`, 0 thin to 1 thick: a ceiling at one height, so it is finer towards the horizon. It goes with the wind, but slowly, as it is high up. */
const thickness = (noise: Texture, drift: Vec2, n: Vec3): Float => {
  const p = n.xz.div(max(n.y, 0).add(0.16)).mul(0.1).sub(drift).toVar(), read = (q: Vec2) => texture(noise, q).level(float(2)).r;
  return smoothstep(0.33, 0.68, read(p as Vec2).mul(0.62).add(read(p.mul(2.7).add(vec2(0.37, 0.11)) as Vec2).mul(0.38))) as Float;
};
/**
 * The finished colour of the closed sky in a direction, with its dark and light places. Land that reaches high up fades into this and not into an even grey:
 * otherwise a mountain that the haze has long hidden still stands in the sky as a pale shape. `noise`, `drift` and `haze` are those of `closingSky`.
 */
export const skyBehind = ({ noise, drift, haze }: { noise: Texture; drift: Vec2; haze(way: Vec3): Vec3 }, way: Vec3): Vec3 =>
  haze(way).mul(ceiling(smoothstep(0.03, 0.55, way.y).mul(NOW.closed) as Float, thickness(noise, drift, way))) as Vec3;

/**
 * The dome with that cloud. Put it around the camera, inside the sky.
 * `noise`: soft lumps in red. `drift`: how far the cloud has gone with the wind, in its own measure. `haze`: the finished colour of far air in a direction, so that the dome ends in it. `shown`: what the picture makes of light.
 */
export function closingSky({ noise, drift, haze, shown: shownOf }: { noise: Texture; drift: Vec2; haze(way: Vec3): Vec3; shown(light: Vec3): Vec3 }): Mesh {
  const m = new NodeMaterial(); m.name = 'closing sky'; m.side = BackSide; m.transparent = true; m.depthWrite = false; m.fog = false;
  m.fragmentNode = Fn(() => {
    const n = normalize(positionLocal.toVarying()).toVar() as Vec3, h = max(n.y, 0).toVar(), s = max(dot(n, NOW.sun), 0).toVar(), { closed } = NOW;
    const thick = thickness(noise, drift, n).toVar();
    // First the thick parts close and the thin ones follow. Over the horizon the air alone is enough to hide the sky.
    const over = smoothstep(thick.oneMinus().mul(0.55), thick.oneMinus().mul(0.55).add(0.45), closed).toVar(), bank = smoothstep(0, closed.mul(0.5).add(0.03), h).oneMinus().mul(smoothstep(0, 0.35, closed));
    // Dark and light in the ceiling, less of it the more snow is in the air below.
    const up = smoothstep(0.03, 0.55, h).toVar(), shown = haze(n).mul(ceiling(up as Float, thick as Float)).toVar();
    // The sun: a pale disc with a ring of light, that goes under as the cloud thickens. A moon does the same, as bright as its glare.
    const through = thick.mul(-0.35).add(1), ring = smoothstep(0.99955, 0.99985, s).mul(0.8).add(pow(s, 900).mul(0.3)).add(pow(s, 90).mul(0.2)).mul(NOW.disc).mul(through);
    shown.assign(mix(shown, shownOf(NOW.glare.mul(8) as Vec3), ring.clamp(0, 1)));
    // A little grain, or so smooth a sky shows steps.
    return vec4(shown.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(200)), max(over, bank).clamp(0, 1));
  })();
  const dome = new Mesh(new SphereGeometry(873, 48, 32), m); dome.frustumCulled = false; dome.renderOrder = -1; return dome;
}
