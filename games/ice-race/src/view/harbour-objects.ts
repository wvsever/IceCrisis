/**
 * Where the things in the harbour come from. The game makes them itself, in houses.ts and harbour-gear.ts, so there is nothing to open here.
 * A test build can put another module in the place of this one, whose `place` then gives all of them.
 */
import type { Matrix4, Object3D, Texture, Vector3 } from 'three';
import type { Thing } from './harbour-plan.ts';

export interface Objects {
  /** The same thing at many places. Each looks along +z and stands on the ground, or floats, at a height of 0. */
  place?(thing: Thing, at: readonly Matrix4[]): Object3D;
  /** Called for every picture, with the place of the camera and the height of the picture in pixels. */
  update?(eye: Vector3, tall: number): void;
}
export const openObjects = (noise: Texture): Promise<Objects> => { void noise; return Promise.resolve({}); };
