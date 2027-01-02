import { Wheel } from '../../../arctic-engine/input/wheel.ts';
/** The wheel for a player with keys: whole in an eighth of a second, and back in a twelfth. A tap still gives a part of it. */
export const keyWheel = () => new Wheel(8, 12);
