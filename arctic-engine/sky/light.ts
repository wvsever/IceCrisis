/** The light that is on now, and the words for it. It lies below the scenes, in `tsl/`, because ice, land and effects read it too; games find it here. */
export type { LightState as Light, LightState, Rgb } from '../contracts/light-state.ts';
export { DAY, DAYLIGHT, NOW, useLight } from '../tsl/light-now.ts';
