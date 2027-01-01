/**
 * What stands beside the road, and what happens to a car that hits it. One list for the rules and for the picture, so what is seen is what is hit. Pure.
 * Heaps of ice, gates, rocks, trees, cabins, cairns and racks stop a car. Poles, signs and cloths fall over and lie there for the rest of the run.
 */
import { RALLY_CAR, type Car } from '../../../../arctic-engine/sim/car.ts';
import type { Ground } from '../../../../arctic-engine/sim/ground.ts';
import type { Note } from '../../../../arctic-engine/sim/pace-notes.ts';
import type { Road } from '../../../../arctic-engine/sim/road.ts';
import { Solid as SolidOf, strike as hit, type Blow as Hit, type Body as Standing, type Fall } from '../../../../arctic-engine/sim/solid.ts';

export type Kind = 'pole' | 'arrow' | 'cloth' | 'ice' | 'gate' | 'rock' | 'tree' | 'cabin' | 'cairn' | 'rack';
/** One of them, as the engine lets a car hit it. */
export interface Body extends Standing { readonly kind: Kind; /** Place on the stage, and metres to the right of the road. */ readonly s: number; readonly side: number; /** Counts the bodies of a kind, and for signs the way they point. */ readonly n: number; readonly way: 'left' | 'right' }
/** What falls over: the share of its speed that the car loses, and how hard that counts for what breaks. */
const FALLS: Partial<Record<Kind, Fall>> = { pole: [0.008, 0.03], cloth: [0.02, 0.03], arrow: [0.04, 0.13] };
export const falls = (b: Body) => b.kind in FALLS;
/** Height of a heap of ice for each metre of its radius. */
export const HEAP = 1.5;
/** The same for a rock. */
export const ROCK = 1.15;
/** A little chance that is always the same. */
const some = (n: number, salt: number) => { let h = Math.imul(n + 1, 374761393) ^ Math.imul(salt + 1, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export const Solid = SolidOf<Body>;
export type Solid = SolidOf<Body>;
export interface Places { road: Road; ground: Pick<Ground, 'height'>; notes: readonly Note[]; /** Metres from the middle of the road to the foot of its bank. */ edge: number; /** Metres from one heap of ice along the road to the next. */ every: number; /** Rocks where there would be heaps of ice. */ stones: boolean; start: number; splits: readonly number[]; finish: number }
/** Something that a stage has besides, in the order of its list. `along`: half its length along the road, where it is not round. */
export interface Extra { kind: Kind; s: number; side: number; r: number; high: number; along?: number }
/** Everything beside the road. `more`: what the land brings with it. `clear` says whether nothing stands within so many metres. */
export function solidOf({ road, ground, notes, edge, every, stones, start, splits, finish }: Places, more?: (clear: (x: number, z: number, far: number) => boolean) => readonly Extra[]): Solid {
  const all: Body[] = [], add = (kind: Kind, s: number, side: number, r: number, high: number, n: number, along = 0, across = 0, way: 'left' | 'right' = 'left') => { const p = road.pointAt(s, side); all.push({ id: all.length, kind, x: p.x, z: p.z, ax: p.tx * along - p.tz * across, az: p.tz * along + p.tx * across, r, top: ground.height(p.x, p.z) + high, s, side, n, way }); };
  const sharp = notes.filter((n) => n.kind === 'bend').filter((n) => n.grade <= 3), gates = [start, ...splits, finish];
  // Poles every 25 metres: even ones left, odd ones right.
  for (let s = 12, n = 0; s < road.length - 8; s += 25, n++) for (const way of [0, 1] as const) add('pole', s, (way ? 1 : -1) * (edge + 1.9 + Math.sin(n * 2.7 + way) * 0.25), 0.05, 1.7, n * 2 + way);
  // Arrows on the outside of sharp bends.
  for (const n of sharp) for (let k = 0; k < 4; k++) add('arrow', n.from + ((n.to - n.from) * (k + 0.5)) / 4, (n.way === 'left' ? 1 : -1) * (edge + 3.1), 0.06, 1.95, k, 0, 0.42, n.way);
  // The posts of the gates.
  gates.forEach((s, n) => { for (const way of [-1, 1]) add('gate', s, way * (edge + 1.6), 0.26, 5, n, 0, 0.2); });
  // Cloths on the banks near the start and the finish.
  [[start + 12, -1], [start + 14, 1], [finish - 46, -1], [finish - 40, 1]].forEach(([s, way], row) => { for (let k = 0; k < 4; k++) add('cloth', s! + k * 5.4, way! * (edge + 2.6), 0.05, 1.1, row * 4 + k, 2.5); });
  // Heaps of ice that the pressure has pushed up: behind the arrows, where somebody who is too fast ends, now and then on the inside where it is tempting to cut, and here and there along the rest.
  let heaps = 0; const heap = (s: number, side: number, r: number) => {
    if (s < start + 40 || s > finish - 60) return; const p = road.pointAt(s, side), near = road.locate(p.x, p.z);
    // Never on another part of the road, nor in one another.
    if (near.far < edge + 0.9 + r || gates.some((g) => Math.abs(g - s) < 12) || all.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.r + r + (falls(b) ? 0.8 : 1.5))) return; if (stones) add('rock', s, side, r, ROCK * r, heaps++); else add('ice', s, side, r, HEAP * r, heaps++);
  };
  sharp.forEach((n, k) => { const out = n.way === 'left' ? 1 : -1; for (const [m, part] of [0.35, 0.62, 0.9].entries()) heap(n.from + (n.to - n.from) * part + some(k, m) * 4, out * (edge + 5 + some(k, m + 10) * 2.5), 1.2 + some(k, m + 20) * 0.5); if (k % 3 === 1) heap((n.from + n.to) / 2, -out * (edge + 2.9), 1.3); });
  for (let s = 90, k = 0; s < finish; s += every, k++) heap(s + some(k, 30) * 30, (some(k, 31) < 0.5 ? -1 : 1) * (edge + 4.2 + some(k, 32) * 9), 1.1 + some(k, 33) * 0.7);
  if (more) { const count = new Map<Kind, number>(), before = all.slice(); for (const e of more((x, z, far) => before.every((b) => Math.hypot(b.x - x, b.z - z) > far + b.r + Math.hypot(b.ax, b.az)))) { const n = count.get(e.kind) ?? 0; count.set(e.kind, n + 1); add(e.kind, e.s, e.side, e.r, e.high, n, e.along ?? 0); } }
  return new Solid(all);
}

/** A blow softer than this, in metres a second, is no blow: the car leans against something. Nobody hears or sees it. */
export const SOFT = 0.6;
/** What the car hit in a step. */
export type Blow = Hit<Body>;
/** Lets the car hit what it touches. `down` has the numbers of what has fallen, and gets those that fall now. */
export const strike = (solid: Solid, c: Car, down: number[]): Blow | null => hit(solid, RALLY_CAR, c, down, (b) => FALLS[b.kind]);
