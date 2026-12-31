import { packIce, type Field, type Floe } from '../../../../arctic-engine/sim/floes.ts';
import { between, next, randomOf } from '../../../../arctic-engine/core/random.ts';

export const SLOTS = 8;
/** Water between two pieces of ice at the start, in metres. The swell takes at most half a metre of it. */
const NARROW = 1.2, WIDE = 2.6;

/**
 * Round pack ice that looks the same from each of the eight places where bears start: it is made for one eighth and
 * turned. So no place is better than another.
 */
export function newArena(seed: number): { field: Field; /** Ids of the ice where the bears start, in order around the arena. */ starts: number[] } {
  const r = randomOf(seed ^ 0x51ab), rings = [[14.5, 1], [26, 1], [31, 1], [40, 1]] as const;
  // The bear of each eighth starts on the second ring; the two outer rings are shifted, so the ice interlocks.
  const seeds = [{ x: 0, z: 0 }], ring: number[] = [-1];
  rings.forEach(([radius], n) => {
    const at = radius + between(r, -1.2, 1.2), off = (n === 2 ? 0.5 : n === 0 ? 0.5 : 0) * (Math.PI / 4) + between(r, -0.09, 0.09);
    for (let k = 0; k < SLOTS; k++) { const a = off + (k * Math.PI) / 4; seeds.push({ x: Math.sin(a) * at, z: Math.cos(a) * at }); ring.push(n); }
  });
  const edge = Array.from({ length: 48 }, (_, n) => { const a = (n / 48) * Math.PI * 2; return [Math.cos(a) * 43, Math.sin(a) * 43]; }).flat();
  // A channel is as wide as its copies in the other eighths: it depends on the rings and on how many places apart they are.
  const widths = new Map<string, number>(), channel = (a: number, b: number) => {
    const [i, j] = ring[a]! < ring[b]! || (ring[a] === ring[b] && a < b) ? [a, b] : [b, a];
    const place = (n: number) => (n === 0 ? 0 : (n - 1) % SLOTS), apart = i === 0 ? 0 : (place(j) - place(i) + SLOTS) % SLOTS, key = `${ring[i]},${ring[j]},${ring[i] === ring[j] ? Math.min(apart, SLOTS - apart) : apart}`;
    let w = widths.get(key); if (w === undefined) widths.set(key, w = NARROW + (WIDE - NARROW) * next(r)); return w;
  };
  const made = packIce(seeds, edge, channel), floes = made.filter((f): f is Floe => !!f);
  return { field: { floes, rev: 1, nextId: seeds.length + 1, sway: 0.5, spread: 0.00001 }, starts: Array.from({ length: SLOTS }, (_, k) => made[1 + SLOTS + k]!.id) };
}
