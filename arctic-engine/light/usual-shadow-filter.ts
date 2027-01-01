/** The soft edge that every shadow of the sun gets, unless a light has a filter of its own. */
import type { DepthTexture, LightShadow } from 'three';
import type { Node } from 'three/webgpu';
import { cos, Fn, interleavedGradientNoise, reference, renderGroup, screenCoordinate, sin, texture, vec2 } from 'three/tsl';
import { discPlaces } from './sun-shadow-filter.ts';

type Float = Node<'float'>; type Inputs = { depthTexture: DepthTexture; shadowCoord: Node<'vec3'>; shadow: LightShadow };
const PLACES = discPlaces(5);

/** How wide the edge is, in shares of the map. Made once for each shadow, so that all materials share it. */
const reaches = new WeakMap<LightShadow, Node<'vec2'>>();
function reachOf(shadow: LightShadow) {
  let r = reaches.get(shadow); if (r) return r;
  const of = <T extends 'vec2' | 'float'>(name: string, type: T) => reference(name, type, shadow as never).setGroup(renderGroup) as unknown as Node<T>;
  r = vec2(of('radius', 'float')).div(of('mapSize', 'vec2')) as unknown as Node<'vec2'>; reaches.set(shadow, r); return r;
}
/**
 * The same five places as in the filter of three.js, turned for every pixel, and so the same picture. Three.js works out a sine and a cosine for
 * each place. Here the whole disc is turned at once, with one of each, as every solid thing in the picture pays for it.
 */
export const usualShadowFilter = Fn((inputs: unknown) => {
  const { depthTexture, shadowCoord, shadow } = inputs as Inputs, reach = reachOf(shadow), way = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2).toVar(), c = cos(way).toVar(), s = sin(way).toVar();
  return PLACES.map(([x, y]) => (texture(depthTexture, shadowCoord.xy.add(vec2(c.mul(x).sub(s.mul(y)), c.mul(y).add(s.mul(x))).mul(reach))) as unknown as { compare(d: Float): Float }).compare(shadowCoord.z))
    .reduce((a, b) => a.add(b)).div(PLACES.length);
});
