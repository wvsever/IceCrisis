/** Shared sampling contract for water reflections, whichever kind of mirror provides them. */
import type { Node } from 'three/webgpu';
import { float, min, smoothstep, vec2 } from 'three/tsl';

type Vec2 = Node<'vec2'>;
type Vec4 = Node<'vec4'>;
type Float = Node<'float'>;

export interface Reflections {
  /**
   * Linear radiance premultiplied by capture/geometry coverage, plus any additive
   * light (which may have zero alpha). Alpha is coverage/confidence, not opacity
   * of the water. A flat mirror includes sky; a coarse mirror leaves sky to the caller.
   * `smear`: projected sampling footprint in UV units, sideways and upwards.
   */
  at(place: Node<'vec3'>, smear: Vec2): Vec4;
}

/** Project a reflected point, fading out over its filter footprint at the edge.
 * Clamp the sample UV even for invalid points: texture reads are unconditional
 * so derivative-based filtering does not run in divergent control flow.
 */
export function reflectionProjection(clip: Vec4, smear: Vec2, ready: Float, near = 0.05) {
  const seen = clip.toVar();
  const uv = seen.xy.div(seen.w.max(near)).mul(vec2(0.5, -0.5)).add(0.5);
  const confidence = ready.mul(seen.w.greaterThan(near).select(float(1), float(0)))
    .mul(smoothstep(0, smear.x.abs().max(0.002), min(uv.x, uv.x.oneMinus())))
    .mul(smoothstep(0, smear.y.abs().max(0.002), min(uv.y, uv.y.oneMinus()))).toVar();
  return { uv: uv.clamp(0, 1), confidence };
}
