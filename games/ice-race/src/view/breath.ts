/** The breath of the bears in the cold air: puffs of the engine that the wind of the ride takes along. All bears share one cloud, in the light of the course. */
import { Vector3 } from 'three';
import type { Node } from 'three/webgpu';
import { vec3 } from 'three/tsl';
import { Breath } from '../../../../arctic-engine/effects/breath.ts';
import { lightOf } from '../../../../arctic-engine/picture/film.ts';
import { NOW } from '../../../../arctic-engine/sky/light.ts';

/** Stands in the scene that is shown; its `update` gets the time once for each picture. */
export const BREATH = new Breath(lightOf(vec3(0.88, 0.9, 0.92).mul(NOW.air) as Node<'vec3'>));
/** Breaths in a second, the share of one in which air leaves the mouth, and in how many puffs. */
const OFTEN = 0.42, OUT = 0.21, PUFFS = 6;
const ahead = new Vector3();

/** One bear that breathes out now and then. */
export class Breathing {
  private last = -1;
  /** `mouth`: in the world. `yaw`: where it looks. `fast`: 0 to 1; above two thirds the wind tears the breath away at once. */
  update(mouth: Vector3, yaw: number, vx: number, vz: number, time: number, fast: number) {
    const puff = Math.floor((((time * OFTEN) % 1) / OUT) * PUFFS); if (puff === this.last) return; this.last = puff; if (puff >= PUFFS || fast > 0.66) return;
    ahead.set(Math.sin(yaw), 0, Math.cos(yaw)); BREATH.puff(mouth.x, mouth.y, mouth.z, vx * 0.9 + ahead.x * 0.6, 0.05, vz * 0.9 + ahead.z * 0.6, 0.42 * (1 - fast * 0.6));
  }
}
