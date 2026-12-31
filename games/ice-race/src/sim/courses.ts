import { FJELL } from './fjell.ts';
import { HARBOUR } from './harbour.ts';
import { PASSAGE } from './passage.ts';
import { PACK_ICE } from './pack-ice.ts';
import { SLALOM } from './slalom.ts';
import type { Course } from './track.ts';

const all: Course[] = [PACK_ICE, HARBOUR];
/** Courses that are not for players yet. Only a test build shows them, see `tryOut`. */
export const TRIALS: readonly Course[] = [SLALOM, FJELL, PASSAGE];
/** All courses, in the order in which the host sees them. The first one is there when a race is made. */
export const COURSES: readonly Course[] = all;
export const courseOf = (id: unknown) => COURSES.find((c) => c.id === id);
/** Adds the trials to the courses. The page and the server each do this when VITE_ICE_RACE_TRIALS is set. */
export function tryOut() { for (const c of TRIALS) if (!all.includes(c)) all.push(c); }
