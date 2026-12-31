/** The air between the arena and what lies far around it. */
import { Vector3 } from 'three';
import { cameraPosition, exp, length, mix, output, positionWorld, smoothstep, vec3, vec4 } from 'three/tsl';
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu';
import { haze, hazeColor } from '../../../common/view/finish.ts';
import { horizon, shownOf } from '../../../ice-race/src/view/film.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
/** Where the sun of this game stands. */
export const SUN = new Vector3(-0.62, 0.3, 0.6).normalize();
export const sunward = vec3(SUN.x, SUN.y, SUN.z);

/** The storm from 0 to 1, read back from the haze that the stage makes of it. */
const storm = haze.sub(0.0022).max(0).div(0.013).sqrt() as unknown as Float;
/**
 * A finished colour for something far away. The land here stands for land that is much larger and further off, so on a clear day the air over it is thinner than
 * the haze over the arena, and clears with height: a foot fades into the sea, a summit stands out. It takes the colour of the sky behind it.
 * In a storm all of it goes the way of everything else.
 */
const aired = () => {
  const way = positionWorld.sub(cameraPosition).toVar(), far = length(way).toVar(), cloud = storm.mul(1.15).min(0.96).toVar(), sky = mix(shownOf(horizon(way.div(far).dot(sunward) as Float)), hazeColor, cloud) as unknown as Vec3;
  const clear = mix(0.74, 0.44, smoothstep(0, 75, positionWorld.y)), depth = far.mul(haze).mul(mix(clear, 1, smoothstep(0.35, 0.75, storm)));
  // A summit goes hardly sooner than the clouds behind it, or it would stand against them as if cut out of paper.
  const most = mix(1, cloud.max(0.7).add(smoothstep(0.45, 0.72, storm).mul(0.1)).min(1), smoothstep(12, 70, positionWorld.y));
  return vec4(mix(shownOf(output.rgb as Vec3), sky, exp(depth.mul(depth).negate()).oneMinus().min(most)), 1);
};
/** Puts a material far away. */
export function distant<M extends MeshStandardNodeMaterial>(m: M): M { m.fog = false; m.outputNode = aired(); return m; }
