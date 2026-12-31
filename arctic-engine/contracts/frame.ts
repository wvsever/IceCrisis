/** What a game knows about the moment that is drawn. The game owns these values and passes them in; a module keeps no global of its own for them. */
import type { Node } from 'three/webgpu';

/** The same water as `Waves` in the rules: height and slope along x and z, at a place in the world given by its x and z. */
export type WaterNode = (at: Node<'vec2'>) => Node<'vec3'>;

/** As inputs of a program on the graphics card. Mostly uniforms, which the game sets once for each frame. A module takes only those that it needs. */
export interface FrameInputs {
  /** Seconds since some moment that the game chooses. It stands still when the game does. */
  time: Node<'float'>;
  /** Direction to the sun, one long. */
  sun: Node<'vec3'>;
  /** Linear light of the sun on a surface that faces it. */
  sunLight: Node<'vec3'>;
  /** Where the wind blows to, along x and z, in metres a second. */
  wind: Node<'vec2'>;
  /** The water, in worlds that have it. */
  water?: WaterNode;
}
