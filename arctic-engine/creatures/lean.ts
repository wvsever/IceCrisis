import type { BufferAttribute, InterleavedBufferAttribute } from 'three';

type Read = Pick<BufferAttribute | InterleavedBufferAttribute, 'count' | 'getX' | 'getY' | 'getZ'>;
/** Metres above the feet under which hair is looked at: on the legs the long hair of the limb meets the short hair of the paw. */
const LEGS = 0.19;
/** How far the outermost layer of hair stands off the skin, and how far it lies along it, for each metre that the hair has: as `coat.ts` draws it. */
const STANDS = 1.35, LIES = 1.25;
/** A triangle of that layer may shrink to this share of the one on the skin. */ const LEAST = 0.15;

/**
 * How much of its lean each hair keeps, from 0 to 1. Long hair that lies down over much shorter hair would reach past the tips of its neighbours: there
 * the layers fold over themselves, which shows as a step around the wrist. `hair` is from root to tip, three numbers for each corner of the skin.
 */
export function keptLean(position: Read, normal: Read, hair: ArrayLike<number>, index: ArrayLike<number>): Float32Array {
  const { count } = position, kept = new Float32Array(count).fill(1), one = new Map<string, number>(), of = new Int32Array(count).fill(-1), corners: number[] = [];
  // Corners that lie in one place, as at the seams of the picture, go together.
  for (let i = 0; i < count; i++) { if (position.getY(i) >= LEGS) continue; const key = `${Math.round(position.getX(i) * 2e4)},${Math.round(position.getY(i) * 2e4)},${Math.round(position.getZ(i) * 2e4)}`; let n = one.get(key); if (n === undefined) { one.set(key, n = corners.length); corners.push(i); } of[i] = n; }
  const size = corners.length, root = new Float64Array(size * 3), up = new Float64Array(size * 3), along = new Float64Array(size * 3), keep = new Float64Array(size).fill(1), from: number[] = [];
  corners.forEach((i, n) => {
    const a = [normal.getX(i), normal.getY(i), normal.getZ(i)], h = [hair[i * 3]!, hair[i * 3 + 1]!, hair[i * 3 + 2]!], stands = h[0]! * a[0]! + h[1]! * a[1]! + h[2]! * a[2]!;
    root.set([position.getX(i), position.getY(i), position.getZ(i)], n * 3);
    for (let k = 0; k < 3; k++) { up[n * 3 + k] = a[k]! * Math.max(0, stands) * STANDS; along[n * 3 + k] = (h[k]! - a[k]! * stands) * LIES; }
  });
  for (let t = 0; t + 2 < index.length; t += 3) { const a = of[index[t]!]!, b = of[index[t + 1]!]!, c = of[index[t + 2]!]!; if (a >= 0 && b >= 0 && c >= 0 && a !== b && b !== c && a !== c) from.push(a, b, c); }
  /** Size of a triangle of the outermost layer against that on the skin; less than nothing when it is turned over. */
  const share = (t: number, lean: boolean) => {
    const at = (n: number, k: number, out: boolean) => root[n * 3 + k]! + (out ? up[n * 3 + k]! + (lean ? along[n * 3 + k]! * keep[n]! : 0) : 0);
    const across = (out: boolean) => { const [a, b, c] = [from[t]!, from[t + 1]!, from[t + 2]!], e = [0, 1, 2].map((k) => at(b, k, out) - at(a, k, out)), f = [0, 1, 2].map((k) => at(c, k, out) - at(a, k, out)); return [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!] as const; };
    const s = across(false), o = across(true), all = s[0] ** 2 + s[1] ** 2 + s[2] ** 2; return all ? (s[0] * o[0] + s[1] * o[1] + s[2] * o[2]) / all : 1;
  };
  // Where hair that stands straight up would fold as well, as between the toes, its lean is not the cause.
  const open: number[] = []; for (let t = 0; t < from.length; t += 3) if (share(t, false) > LEAST * 2) open.push(t);
  for (let round = 0; round < 14; round++) {
    const less = new Set<number>(); for (const t of open) if (share(t, true) < LEAST) for (let k = 0; k < 3; k++) less.add(from[t + k]!);
    if (!less.size) break; for (const n of less) keep[n] = Math.max(0.15, keep[n]! * 0.8);
    // The neighbours follow, so the change has no edge of its own.
    for (let ring = 0; ring < 3; ring++) for (let t = 0; t < from.length; t += 3) { const a = from[t]!, b = from[t + 1]!, c = from[t + 2]!, most = Math.min(keep[a]!, keep[b]!, keep[c]!) + 0.12; for (const n of [a, b, c]) if (keep[n]! > most) keep[n] = most; }
  }
  for (let i = 0; i < count; i++) if (of[i]! >= 0) kept[i] = keep[of[i]!]!; return kept;
}
