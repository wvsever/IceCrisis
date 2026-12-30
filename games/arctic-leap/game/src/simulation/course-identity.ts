import type { Course } from './course';
import type { CourseProfile } from '../world/generate';

/** Exact, versioned static-course identity; no quantization or dynamic state. */
export const COURSE_IDENTITY_VERSION = 1;

function encode(value: unknown): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Non-finite course identity number');
    // ECMAScript JSON number representation: negative zero is encoded as zero.
    return JSON.stringify(value);
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return JSON.stringify(value);
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (let i = 0; i < value.length; i++) {
      if (!Object.hasOwn(value, i)) throw new Error('Sparse course identity array');
      parts.push(encode(value[i]));
    }
    if (Object.keys(value).length !== value.length) throw new Error('Unexpected course identity array property');
    return '[' + parts.join(',') + ']';
  }
  if (typeof value !== 'object' ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null))
    throw new Error('Unsupported course identity value');
  const obj = value as Record<string, unknown>;
  return '{' + Object.keys(obj).sort().map(key => JSON.stringify(key) + ':' + encode(obj[key])).join(',') + '}';
}

/** UTF-8 bytes of this string are the input to SHA-256. Object key order is
 * canonical, array order is significant, numbers are exact JSON numbers.
 * This is byte identity, not a tolerance-based equivalence predicate.
 */
export function canonicalCourseIdentity(course: Course, profile: CourseProfile): string {
  return encode({ schema: COURSE_IDENTITY_VERSION, profile, course });
}
