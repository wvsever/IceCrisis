/** What the checks need of the rules inside a page, see driver.mjs. */
export { autopilot } from '../src/sim/autopilot.ts';
import { tryOut } from '../src/sim/courses.ts';
export { COURSES, courseOf } from '../src/sim/courses.ts';
export { boostPower, decode, encode, newRace, pack, step } from '../src/sim/race.ts';

tryOut();
