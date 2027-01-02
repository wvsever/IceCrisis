/** The air between the arena and what lies far around it. */
import { Vector3 } from 'three';
import { cameraPosition, exp, length, mix, output, positionWorld, pow, smoothstep, vec3, vec4 } from 'three/tsl';
import type { MeshStandardNodeMaterial, Node } from 'three/webgpu';
import { closed, haze } from '../../../../arctic-engine/client/finish.ts';
import { airBehind } from '../../../../arctic-engine/client/weather.ts';
import { shownOf } from '../../../../arctic-engine/picture/film.ts';

type Vec3 = Node<'vec3'>;
/** Where the sun of this game stands. */
export const SUN = new Vector3(-0.62, 0.3, 0.6).normalize();
export const sunward = vec3(SUN.x, SUN.y, SUN.z);

/**
 * A finished colour for something far away. The land here stands for land that is much larger and further off, so on a clear day the air over it is thinner than
 * the haze over the arena, and clears with height: a foot fades into the sea, a summit stands out. It takes the colour of the sky behind it.
 * In a storm all of it goes the way of everything else.
 */
const aired = () => {
  const way = positionWorld.sub(cameraPosition).toVar(), far = length(way).toVar(), depth = far.mul(haze).mul(mix(mix(1, 0.6, smoothstep(0, 75, positionWorld.y)), 1, closed)).toVar();
  return vec4(mix(shownOf(output.rgb as unknown as Vec3), airBehind, exp(pow(depth, closed.add(2)).negate()).oneMinus()), 1);
};
/** Puts a material far away. */
export function distant<M extends MeshStandardNodeMaterial>(m: M): M { m.fog = false; m.outputNode = aired(); return m; }
