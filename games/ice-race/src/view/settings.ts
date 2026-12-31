import type { Course } from '../sim/track.ts';
import { PACK_ICE_SETTING } from './pack-ice.ts';
import type { Setting } from './setting.ts';

/** Landscapes that not everyone sees are fetched when they are needed. */
const OTHERS: Record<string, () => Promise<Setting>> = {
  harbour: async () => (await import('./harbour.ts')).HARBOUR_SETTING,
  passage: async () => (await import('./passage.ts')).PASSAGE_SETTING,
  slalom: async () => (await import('./slalom.ts')).SLALOM_SETTING,
};

/** The landscape of a course. */
export async function settingOf(course: Course): Promise<Setting> {
  const setting = await OTHERS[course.id]?.() ?? PACK_ICE_SETTING; await setting.load?.();
  return setting;
}
