/** What lies around the ice of this game: the coast that is home, the station on it, and icebergs out at sea. */
import type { Vector3 } from 'three';
import type { Models } from '../../../../arctic-engine/client/assets.ts';
import type { Stage } from '../../../../arctic-engine/client/stage.ts';
import { SUNWARD } from '../../../../arctic-engine/ice/frozen.ts';
import { coast, ground } from './coast.ts';
import { icebergs } from './icebergs.ts';
import { free, PADS, station } from './station.ts';

export function landscape(stage: Stage, models: Models, sun: Vector3) {
  const way = sun.clone().normalize(), height = ground(PADS); SUNWARD.value.copy(way);
  stage.scenery.add(coast(way, height, free), station(height)); icebergs(stage, models);
}
