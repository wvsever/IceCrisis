import { Group, type Texture } from 'three';
import type { SnowCourse } from '../../sim/snow-course.ts';
import { mountains } from '../mountain.ts';
import type { Landscape } from '../setting.ts';

/** What stands along a snow course. STUB: only the mountains. */
export async function scenery(course: SnowCourse, noise: Texture): Promise<Landscape> {
  void course; void noise; const root = new Group(); root.add(mountains());
  return Promise.resolve({ root, update() {} });
}
