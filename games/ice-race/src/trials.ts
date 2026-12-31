/** Imported before everything else, so that all lists of courses already have the trials in them. */
import { tryOut } from './sim/courses.ts';

if (import.meta.env.VITE_ICE_RACE_TRIALS) tryOut();
