import { Wheel } from '../../../arctic-engine/input/wheel.ts';
/** The wheel for whoever steers with keys: quick, because the truck is slow enough by itself. */
export const keyWheel = () => new Wheel(8, 12);
