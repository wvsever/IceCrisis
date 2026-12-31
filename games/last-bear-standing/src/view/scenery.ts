import type { Models } from '../../../common/view/assets.ts';
import type { Stage } from '../../../common/view/stage.ts';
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
