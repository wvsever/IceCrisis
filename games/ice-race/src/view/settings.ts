import { HARBOUR } from '../sim/harbour.ts';
import type { Course } from '../sim/track.ts';
import { PACK_ICE_SETTING } from './pack-ice.ts';
import type { Setting } from './setting.ts';

/** The landscape of a course. Those that not everyone sees are fetched when they are needed. */
export async function settingOf(course: Course): Promise<Setting> {
  if (course !== HARBOUR) return PACK_ICE_SETTING;
  const { HARBOUR_SETTING } = await import('./harbour.ts'); await HARBOUR_SETTING.load?.();
  return HARBOUR_SETTING;
}
