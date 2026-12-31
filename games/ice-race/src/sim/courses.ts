import { FJELL } from './fjell.ts';
import { HARBOUR } from './harbour.ts';
import { PACK_ICE } from './pack-ice.ts';
import type { Course } from './track.ts';

/** All courses, in the order in which the host sees them. The first one is there when a race is made. */
export const COURSES: readonly Course[] = [PACK_ICE, HARBOUR, FJELL];
export const courseOf = (id: unknown) => COURSES.find((c) => c.id === id);
