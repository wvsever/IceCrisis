import type { Models } from '../../../common/view/assets.ts';
import type { Stage } from '../../../common/view/stage.ts';

/** What lies around the arena, too far away for a bear to reach. */
export function furnish(stage: Stage, models: Models): void | Promise<void> {
  stage.bergs(models, [[-95, 60, 1.5, 0.5], [120, 90, 2.4, 2.1], [30, -140, 2.1, 4], [-150, -60, 3, 1.2], [80, -90, 1.3, 5.2], [-40, 170, 2.6, 3.3], [190, -20, 3.1, 0.2]]);
}
