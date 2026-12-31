/** What water needs from a mirror, whichever kind it is. */
import type { Node } from 'three/webgpu';

export interface Reflections {
  /**
   * What is seen by way of the water at a place above it, where the look ends after it left the water. Linear light in RGB, times alpha; alpha: whether something stands there, the rest is sky.
   * `smear`: how far waves too small to see spread it, sideways and upwards, as parts of the picture.
   */
  at(place: Node<'vec3'>, smear: Node<'vec2'>): Node<'vec4'>;
}
