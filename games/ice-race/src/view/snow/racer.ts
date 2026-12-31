import type { Object3D, Sprite, Vector3 } from 'three';
import type { Pose } from '../../net/pilot.ts';
import type { Fall } from '../../sim/calving.ts';
import type { Boat } from '../../sim/race.ts';
import type { Course } from '../../sim/track.ts';
import type { Moments } from '../boat.ts';
import type { Presence } from '../see-through.ts';

/** Whatever someone races in, as the picture sees it: a boat or a scooter. */
export interface Racer {
  readonly root: Object3D;
  /** The name over it, and how far that was lifted to stay readable. */ readonly tag: Sprite | null; lifted: number;
  /** How high waves carry it. */ readonly lift: number;
  /** Where its bear looks besides, in radians to the left. */ glance: number;
  /** What it leaves behind it in the water. */ readonly wake?: { readonly mesh: Object3D; clear(): void };
  /** Less than one while it is in the way of the camera. */ readonly there?: Presence;
  update(course: Course, pose: Pose, boat: Boat, time: number, seconds: number, eye: Vector3, falls: readonly Fall[]): Moments;
  dispose(): void;
}
/** A part of a scooter that touches the snow, in the world. */
export interface Contact { kind: 'ski' | 'track'; x: number; y: number; z: number; /** Half its width in metres. */ half: number; /** How hard it presses, 0 in the air to 1. */ press: number }
