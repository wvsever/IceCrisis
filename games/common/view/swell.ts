import { cos, sin, uniform, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Seconds, for everything that moves with the sea. */
export const seaTime = uniform(0);
/** How high the sea goes: 1 on a quiet day, more in a storm. Set by the stage, for the picture and the graphics card alike. */
export const seaHeight = uniform(1);
/** Long waves: height in metres, how they turn along x and z, and how fast. */
const WAVES = [[0.075, 0.11, 0.03, 0.9], [0.06, -0.05, 0.16, -0.75], [0.026, 0.27, 0.19, 1.55]] as const;
/** Height of the sea. For the eye only: the rules know a flat sea, and what floats is drawn on top of this one. */
export const swellAt = (x: number, z: number, t: number) => WAVES.reduce((sum, [a, kx, kz, w]) => sum + a * Math.sin(x * kx + z * kz + t * w), 0) * seaHeight.value;
type F = Node<'float'>;
/** The same on the graphics card, with its slopes in y and z. */
export const swell = (x: F, z: F) => {
  const sum = vec3(0).toVar();
  for (const [a, kx, kz, w] of WAVES) { const p = x.mul(kx).add(z.mul(kz)).add(seaTime.mul(w)).toVar(), c = cos(p).mul(a).toVar(); sum.addAssign(vec3(sin(p).mul(a), c.mul(kx), c.mul(kz))); }
  return sum.mul(seaHeight);
};
