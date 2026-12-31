/** Seeded numbers for the rules. Nothing in a simulation may use Math.random or a clock. */
export interface Random { /** The whole state, so a match can be kept and played again. */ s: number }
export const randomOf = (seed: number): Random => ({ s: seed >>> 0 });
/** From 0 up to 1 (mulberry32). */
export function next(r: Random): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0;
  let t = r.s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const between = (r: Random, a: number, b: number) => a + (b - a) * next(r);
/** A whole number from 0 up to `count`; there has to be something to pick. */
export function pick(r: Random, count: number): number { if (!(count >= 1)) throw new RangeError(`Nothing to pick from: ${count}`); return Math.min(count - 1, Math.floor(next(r) * count)); }
/** Fingerprint of a state (FNV-1a over its JSON): equal states give equal text. */
export function digest(value: unknown): string {
  const text = JSON.stringify(value); let h = 0x811c9dc5;
  for (let n = 0; n < text.length; n++) h = Math.imul(h ^ text.charCodeAt(n), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
