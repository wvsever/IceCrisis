import { Group, type Texture, type Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { SnowCourse } from '../../sim/snow-course.ts';

export type Kind = /** Fine snow that hangs in the air and drifts away. */ 'powder' | /** Lumps that fly in an arc and lie still. */ 'clods' | /** Sparks of ice from a ski or a stud. */ 'chips';
export interface Burst { kind: Kind; /** How many. A part of one is kept until the next time. */ count: number; x: number; y: number; z: number; /** Metres a second. */ vx: number; vy: number; vz: number; /** How far they start from this place, and how much their speeds differ. */ wide: number; wild: number; /** Width of one in metres. */ size: number; /** Seconds. */ life: number }

/** All snow that flies, moved on the graphics card. STUB: nothing yet. */
export class Powder {
  readonly root = new Group();
  constructor(course: SnowCourse, noise: Texture, heights: Texture) { void course; void noise; void heights; }
  /** `id` tells sources apart, so parts of a count add up. */
  emit(id: number, burst: Burst) { void id; void burst; }
  /** `seconds` of 0 is a still picture. */
  update(time: number, seconds: number, eye: Vector3, tall: number) { void time; void seconds; void eye; void tall; }
  /** Before the picture: moves everything on. */
  render(renderer: WebGPURenderer) { void renderer; }
}
