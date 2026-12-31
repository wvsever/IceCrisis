import { cos, sin, uniform, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Seconds, for everything that moves with the sea. */
export const seaTime = uniform(0);
const A = 0.075, B = 0.06;
/** Height of the sea. For the eye only: the rules know a flat sea, and what floats is drawn on top of this one. */
export const swellAt = (x: number, z: number, t: number) => A * Math.sin(x * 0.11 + z * 0.03 + t * 0.9) + B * Math.sin(z * 0.16 - x * 0.05 - t * 0.75);
type F = Node<'float'>;
/** The same on the graphics card, with its slopes in y and z. */
export const swell = (x: F, z: F) => {
  const p = x.mul(0.11).add(z.mul(0.03)).add(seaTime.mul(0.9)), q = z.mul(0.16).sub(x.mul(0.05)).sub(seaTime.mul(0.75));
  return vec3(sin(p).mul(A).add(sin(q).mul(B)), cos(p).mul(A * 0.11).sub(cos(q).mul(B * 0.05)), cos(p).mul(A * 0.03).add(cos(q).mul(B * 0.16)));
};
