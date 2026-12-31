/** What a material hands over, and who makes the picture of it. See decision 0005. */
import type { Node } from 'three/webgpu';

/** What a surface sends to the eye, before any exposure or film curve. */
export interface SurfaceLight {
  /** Linear light in the working colour space. */
  light: Node<'vec3'>;
  /** Which share of it comes from the sky and not from the sun or a lamp, 0 to 1. A last pass may darken only that share where things touch. */
  skyShare: Node<'float'>;
  /** How much it covers what lies behind, 0 to 1. */
  opacity: Node<'float'>;
}

/**
 * Turns light into what the picture of this game expects: a point on a film curve, or the light itself. The game passes it in.
 * Exposure is applied here or in the last pass, in one place, and never by a material.
 * `transparent` is known when the program is made, so it is no node.
 */
export type Finish = (surface: SurfaceLight, transparent: boolean) => Node<'vec4'>;
