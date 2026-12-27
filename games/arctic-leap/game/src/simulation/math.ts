export interface Vec3 { x: number; y: number; z: number }
export interface Point { x: number; z: number }

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function wrapAngle(a: number): number {
  const turn = 2 * Math.PI;
  return a - turn * Math.floor((a + Math.PI) / turn);
}

export function turnTowards(from: number, to: number, step: number): number {
  return wrapAngle(from + clamp(wrapAngle(to - from), -step, step));
}

/** Heading convention shared with the models: zero faces +Z, positive turns towards +X. */
export const headingOf = (x: number, z: number) => Math.atan2(x, z);

/** Seeded generator (mulberry32). */
export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
