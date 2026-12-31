import { vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { LongWaves } from '../../../arctic-engine/water/long-waves.ts';

/** The long waves of the sea around the bears. For the eye only: the rules know a flat sea, and what floats is drawn on top of this one. */
export const SWELL = new LongWaves([[0.075, 0.11, 0.03, 0.9], [0.06, -0.05, 0.16, -0.75], [0.026, 0.27, 0.19, 1.55]]);
/** Seconds, for everything that moves with the sea, and how high the sea goes. Set by the stage. */
export const seaTime = SWELL.time, seaHeight = SWELL.much;
/** Height of the sea at a place, and the same on the graphics card with its slopes in y and z. */
export const swellAt = SWELL.heightAt, swell = (x: Node<'float'>, z: Node<'float'>) => SWELL.at(vec2(x, z));
