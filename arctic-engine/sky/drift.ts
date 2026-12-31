/** Shadows of clouds that drift over the land around the course. The course itself always lies in the sun, so it stays easy to read. */
import type { Node } from 'three/webgpu';
import { float, length, mix, smoothstep, texture, vec2 } from 'three/tsl';
import { clouds } from '../ice/frozen.ts';
import { NOW } from './light.ts';
import { shared } from '../tsl/uniforms.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
/** The time of the race, in seconds. */
export const drift = shared(0);
/** How much of the sun reaches a place, 0 to 1. One read of the smooth picture of the ice, looked up where the ray to the sun comes through sea level. */
export const sunThrough = (at: Vec3) => {
  const over = at.y.div(NOW.sun.y), p = at.xz.sub(vec2(over.mul(NOW.sun.x), over.mul(NOW.sun.z))), cloud = texture(clouds(), p.div(820).add(vec2(drift.mul(0.0052), drift.mul(0.0021)))).level(float(2)).b;
  return mix(1, 0.3, smoothstep(0.47, 0.6, cloud).mul(smoothstep(215, 330, length(at.xz)))) as unknown as Float;
};
