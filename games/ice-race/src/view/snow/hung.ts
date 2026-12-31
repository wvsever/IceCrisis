import { Group, type Vector3 } from 'three';
import { FISH_AWAY } from '../../sim/fish.ts';
import type { Race } from '../../sim/race.ts';
import type { SnowCourse } from '../../sim/snow-course.ts';
import { swimmer } from '../fish.ts';
import type { Models } from '../models.ts';

/** The fish that hang over the trail. STUB: they float. */
export class HungFish {
  readonly root = new Group();
  private readonly fish; private readonly course: SnowCourse;
  constructor(course: SnowCourse, models: Models) { this.course = course; this.fish = course.FISH.map(({ a }) => { const f = swimmer(models, 3); f.root.position.set(a.x, course.snow.height(a.x, a.z) + 1.9, a.z); this.root.add(f.root); return f; }); }
  update(race: Race | null, part: number, seconds: number, eye: Vector3) { void part; void FISH_AWAY; void this.course; this.fish.forEach((f, n) => { f.root.visible = (!race || race.tick >= race.fish[n]!) && f.root.position.distanceTo(eye) < 110; if (f.root.visible) f.mixer.update(seconds); }); }
}
