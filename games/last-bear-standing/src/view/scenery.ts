import type { Models } from '../../../../arctic-engine/client/assets.ts';
import type { Stage } from '../../../../arctic-engine/client/stage.ts';
import { SUNWARD } from '../../../../arctic-engine/ice/frozen.ts';
import { SUN } from './air.ts';
import { bergs } from './bergs.ts';
import { drift } from './drift.ts';
import { land } from './land.ts';

/** What lies around the arena, too far away for a bear to reach. */
export async function furnish(stage: Stage, _models: Models): Promise<void> {
  SUNWARD.value.copy(SUN);
  stage.scenery.add(await land(), await bergs(), await drift());
}
