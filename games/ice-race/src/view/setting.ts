import type { Node, WebGPURenderer } from 'three/webgpu';
import type { Object3D, Texture, Vector3, Material } from 'three';
import type { Fall } from '../sim/calving.ts';
import type { Course } from '../sim/track.ts';
import type { Sound } from '../sound.ts';
import type { Lamps } from './lamps.ts';
import type { Light } from '../../../../arctic-engine/sky/light.ts';
import type { Veil } from '../../../../arctic-engine/picture/picture.ts';
import type { Range } from '../../../../arctic-engine/land/mountain.ts';
import type { Spray } from './spray.ts';

/** What a landscape gets to work with. */
export interface Ground { noise: Texture; /** Height of the land. */ height(x: number, z: number): number; spray: Spray; sound: Sound; /** The cloth over the start. */ banner: Material; renderer: WebGPURenderer; /** The mountains around it. */ mountains(range?: Range): Object3D; /** Height of the water at a place, and how it slopes along x and z, for shaders. */ waves(p: Node<'vec2'>): Node<'vec3'> }
/** What moves on the water now: the tick of the race, in fractions and 0 before there is one, and the boats. */
export interface Traffic { tick: number; boats: readonly { x: number; z: number; yaw: number; y: number; vx: number; vz: number }[]; /** The boat that the camera follows, if it is known. */ own?: number }
export const QUIET: Traffic = { tick: 0, boats: [] };
/** What stands around a course and what moves in it. */
export interface Landscape { root: Object3D; /** Where things that ride the waves meet the water, as lines between two places. */ hulls?: readonly (readonly [ax: number, az: number, bx: number, bz: number])[]; /** Lamps, already in `root`. */ lamps?: Lamps; /** Fog for the last pass, on WebGPU. */ veil?: Veil | null; update(time: number, eye: Vector3, height: number, falls: readonly Fall[], collapses: readonly number[], seconds: number, traffic: Traffic): void }

/** How the land around a course looks. `s` is the place on the lap, `side` is 1 for the right bank and -1 for the left one. All numbers go from 0 to 1 unless it says otherwise. */
export interface Setting {
  course: Course;
  /** Without it there is daylight. */ light?: Light;
  /** No land and no pack ice around the course, only water with waves; see `sea` in the plan of the course. */ openSea?: boolean;
  /** How bare the ground is. */ stony(s: number, side: number): number;
  /** How flat the land is, so houses can stand on it. */ level(s: number, side: number): number;
  /** Old blue ice along the banks. */ deepIce(s: number): number;
  /** A built edge: straight, without broken ice. */ quay(s: number, side: number): number;
  /** Metres that the land lies higher than pack ice, `inland` metres from the bank. */ raise(s: number, side: number, inland: number): number;
  /** Keeps broken ice away from a place on the bank. */ isOpen(s: number, side: number): boolean;
  /** Something stands here, so no iceberg or ridge is put in its way. */ isTaken(x: number, z: number): boolean;
  isBuilt(x: number, z: number): boolean;
  /** Builds the landscape. It may have to load something first. */ build(ground: Ground): Promise<Landscape>;
  load?(): Promise<void>;
}
