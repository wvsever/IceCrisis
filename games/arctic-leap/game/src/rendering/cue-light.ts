import { Color } from 'three';
import { lightOf } from './picture-mix';

/** Light behind the colours of `cues.ts`, for the nodes. The film makes strong colours paler, so the verdicts are close to the strongest that it can show. */
export const MARK_LIGHT = {
  safe: new Color(0, 0.62, 0.20), uncertain: new Color(1.17, 0.47, 0), water: new Color(1.28, 0.05, 0.06),
  ring: lightOf(0xffffff), shade: lightOf(0x0f3560), rim: new Color(0.011, 0.035, 0.054),
} as const;
