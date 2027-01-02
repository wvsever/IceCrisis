/**
 * What stands beside the road, and what happens to a car that hits it. One list for the rules and for the picture, so what is seen is what is hit. Pure.
 * Heaps of ice, gates, rocks, trees, cabins, houses, cairns, racks and the railings of bridges, the walls of a tunnel and walls of ploughed snow stop a car. Poles, signs and cloths fall over and lie there for the rest of the run.
 */
import { smooth } from '../../../../arctic-engine/core/rolling.ts';
import { RALLY_CAR, type Car } from '../../../../arctic-engine/sim/car.ts';
import type { Ground } from '../../../../arctic-engine/sim/ground.ts';
import { LEAST, PIECE, THICK as SNOW, type Walls } from './snow-walls.ts';
import type { Cavern } from './cavern.ts';
import type { Note } from '../../../../arctic-engine/sim/pace-notes.ts';
import type { Road } from '../../../../arctic-engine/sim/road.ts';
import { join, Solid as SolidOf, strike as hit, type Blow as Hit, type Body as Standing, type Fall } from '../../../../arctic-engine/sim/solid.ts';

export type Kind = 'pole' | 'arrow' | 'cloth' | 'ice' | 'gate' | 'rock' | 'tree' | 'cabin' | 'cairn' | 'rack' | 'rail' | 'wall' | 'house' | 'lamp' | 'guard' | 'snow';
/** One of them, as the engine lets a car hit it. */
export interface Body extends Standing { readonly kind: Kind; /** Place on the stage, and metres to the right of the road. */ readonly s: number; readonly side: number; /** Counts the bodies of a kind, and for signs the way they point. */ readonly n: number; readonly way: 'left' | 'right'; /** What a barrier is made of, where stages have more than one kind. */ readonly made?: 'concrete' | 'steel' | 'pillar' }
/** What falls over: the share of its speed that the car loses, and how hard that counts for what breaks. */
const FALLS: Partial<Record<Kind, Fall>> = { pole: [0.008, 0.03], cloth: [0.02, 0.03], arrow: [0.04, 0.13] };
export const falls = (b: Body) => b.kind in FALLS;
/** Metres that the rails go on before and after a bridge. */ export const RUN = 36;
/** The low walls of stone: length of a piece, half the width, and height. */ export const LOW = { long: 4, half: 0.22, high: 0.78 } as const;
/** Guard stones of granite: metres from one to the next, half their width, and height. Read from photographs, where they stand between one and a half and four metres apart. */ export const GUARD = { every: 2.1, r: 0.24, high: 0.8 } as const;
/** The blocks of rock along Trollstigen, larger and closer together, the walls of concrete, and the railing of the bridge with the pillars at its ends. Read from photographs. */ export const BLOCK = { every: 1.75, r: 0.36, high: 0.95 } as const, CONCRETE = { half: 0.22, high: 0.8 } as const, STEEL = { r: 0.1, high: 1.05 } as const, PILLAR = { half: 0.3, high: 1.35 } as const;
/** Height of a heap of ice for each metre of its radius. */
export const HEAP = 1.5;
/** The same for a rock. */
export const ROCK = 1.15;
/** A little chance that is always the same. */
const some = (n: number, salt: number) => { let h = Math.imul(n + 1, 374761393) ^ Math.imul(salt + 1, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export const Solid = SolidOf<Body>;
export type Solid = SolidOf<Body>;
export interface Places { road: Road; ground: Pick<Ground, 'height'>; notes: readonly Note[]; /** Metres from the middle of the road to the foot of its bank. */ edge: number; /** Metres from one heap of ice along the road to the next. */ every: number; /** Rocks where there would be heaps of ice. */ stones: boolean; start: number; splits: readonly number[]; finish: number; /** From and to along the road, and metres from the middle to the railings. */ bridges: readonly (readonly [from: number, to: number])[]; rail: number; /** The railings at the edges of a deck that is wider than the road. */ outer?: readonly number[]; /** Where the road lies in a mountain. */ tunnel: { readonly from: number; readonly to: number; readonly hood: number; readonly cavern: Cavern; dug(x: number, z: number): number } | null; /** The road ends before a closed mouth. */ shut?: boolean; /** Where low walls of stone stand: whether the land drops away beside the road, to the left (-1) or to the right (1). Null where there are none. */ drops: ((s: number, way: number) => boolean) | null; /** What stands at the edge of the road, in metres along it, in place of walls wherever the land drops. */ fences?: readonly (readonly [from: number, to: number, way: number, made: 'stones' | 'concrete' | 'steel'])[]; /** The walls of ploughed snow beside the road, and the height of the road. */ walls?: Walls | null; level?: (s: number) => number; /** Rows of guard stones: from and to along the road, and the side. */ guards?: readonly (readonly [from: number, to: number, way: number])[]; /** Half of how thick those of `drops` are, where they are rails and not of stone. */ thin?: number; /** Whether a house or another thing that was measured stands within so many metres: no rock lies there. */ built?: (x: number, z: number, far: number) => boolean }
/** Something that a stage has besides, in the order of its list. `along`: half its length along the road, where it is not round. */
export interface Extra { kind: Kind; s: number; side: number; r: number; high: number; along?: number; /** Its place, and half its length along x and z, where it does not lie along the road. `high` is then its top. */ at?: readonly [x: number, z: number, ax: number, az: number] }
/** Everything beside the road. `more`: what the land brings with it. `clear` says whether nothing stands within so many metres. */
export function solidOf({ road, ground, notes, edge, every, stones, start, splits, finish, bridges, rail, outer, tunnel, shut, drops, thin = LOW.half, built, guards, fences, walls: cut, level }: Places, more?: (clear: (x: number, z: number, far: number) => boolean) => readonly Extra[]): Solid {
  const all: Body[] = [], add = (kind: Kind, s: number, side: number, r: number, high: number, n: number, along = 0, across = 0, way: 'left' | 'right' = 'left') => { const p = road.pointAt(s, side); /* No pole or sign stands on the next leg of the road. */ if (drops && kind !== 'rail' && road.locate(p.x, p.z).far < edge + 1.1) return; all.push({ id: all.length, kind, x: p.x, z: p.z, ax: p.tx * along - p.tz * across, az: p.tz * along + p.tx * across, r, top: ground.height(p.x, p.z) + high, s, side, n, way }); };
  const sharp = notes.filter((n) => n.kind === 'bend').filter((n) => n.grade <= 3), gates = [start, ...splits, finish], held = (s: number) => bridges.some(([a, b]) => s > a - 4 && s < b + 4) || (!!tunnel && s > tunnel.from - 9 && s < tunnel.to + 9);
  // Poles every 25 metres: even ones left, odd ones right.
  for (let s = 12, n = 0; s < road.length - 8; s += 25, n++) if (!held(s)) for (const way of [0, 1] as const) if (!guards?.some(([a, b, k]) => k === (way ? 1 : -1) && s > a - 1 && s < b + 1)) add('pole', s, (way ? 1 : -1) * (edge + 1.9 + Math.sin(n * 2.7 + way) * 0.25), 0.05, 1.7, n * 2 + way);
  // Arrows on the outside of sharp bends.
  for (const n of sharp) for (let k = 0; k < 4; k++) if (!held(n.from + ((n.to - n.from) * (k + 0.5)) / 4)) add('arrow', n.from + ((n.to - n.from) * (k + 0.5)) / 4, (n.way === 'left' ? 1 : -1) * (edge + 3.1), 0.06, 1.95, k, 0, 0.42, n.way);
  // The posts of the gates.
  gates.forEach((s, n) => { for (const way of [-1, 1]) add('gate', s, way * (edge + 1.6), 0.26, 5, n, 0, 0.2); });
  // Cloths on the banks near the start and the finish.
  [[start + 12, -1], [start + 14, 1], [finish - 46, -1], [finish - 40, 1]].forEach(([s, way], row) => { for (let k = 0; k < 4; k++) if (!held(s! + k * 5.4)) add('cloth', s! + k * 5.4, way! * (edge + 2.6), 0.05, 1.1, row * 4 + k, 2.5); });
  // Heaps of ice that the pressure has pushed up: behind the arrows, where somebody who is too fast ends, now and then on the inside where it is tempting to cut, and here and there along the rest.
  let heaps = 0; const heap = (s: number, side: number, r: number) => {
    if (s < start + 40 || s > finish - 60 || held(s)) return; const p = road.pointAt(s, side), near = road.locate(p.x, p.z);
    // Never on another part of the road, nor in one another.
    if (near.far < edge + 0.9 + r || gates.some((g) => Math.abs(g - s) < 12) || built?.(p.x, p.z, r + 1) || all.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.r + r + (falls(b) ? 0.8 : 1.5))) return; if (stones) add('rock', s, side, r, ROCK * r, heaps++); else add('ice', s, side, r, HEAP * r, heaps++);
  };
  sharp.forEach((n, k) => { const out = n.way === 'left' ? 1 : -1; for (const [m, part] of [0.35, 0.62, 0.9].entries()) heap(n.from + (n.to - n.from) * part + some(k, m) * 4, out * (edge + 5 + some(k, m + 10) * 2.5), 1.2 + some(k, m + 20) * 0.5); if (k % 3 === 1) heap((n.from + n.to) / 2, -out * (edge + 2.9), 1.3); });
  for (let s = 90, k = 0; s < finish; s += every, k++) heap(s + some(k, 30) * 30, (some(k, 31) < 0.5 ? -1 : 1) * (edge + 4.2 + some(k, 32) * 9), 1.1 + some(k, 33) * 0.7);
  if (more) { const count = new Map<Kind, number>(), before = all.slice(); for (const e of more((x, z, far) => before.every((b) => Math.hypot(b.x - x, b.z - z) > far + b.r + Math.hypot(b.ax, b.az)))) { const n = count.get(e.kind) ?? 0; count.set(e.kind, n + 1); if (e.at) { const [x, z, ax, az] = e.at; all.push({ id: all.length, kind: e.kind, x, z, ax, az, r: e.r, top: e.high, s: e.s, side: e.side, n, way: 'left' }); } else add(e.kind, e.s, e.side, e.r, e.high, n, e.along ?? 0); } }
  // Along a bridge, and before and after it, where they come closer to the road from its shoulder.
  let n = 0; if (!fences) for (const [a, b] of bridges) {
    const many = Math.ceil((b - a + 2 * RUN) / 6), long = (b - a + 2 * RUN) / many, out = (s: number) => rail + (edge + 0.85 - rail) * smooth(2, 22, Math.max(a - s, s - b));
    for (let k = 0; k < many; k++) for (const way of [-1, 1]) { const s = a - RUN + k * long; if (tunnel && s > tunnel.from && s < tunnel.to + 1) continue; const from = out(s), to = out(s + long); add('rail', s + long / 2, (way * (from + to)) / 2, 0.1, 1.15, n++, long / 2, (way * (to - from)) / 2); }
    if (outer) for (let k = 0, all = Math.ceil((b - a) / 6), l = (b - a) / all; k < all; k++) for (const side of outer) add('rail', a + (k + 0.5) * l, side, 0.1, 1.15, n++, l / 2);
  }
  if (drops && fences) fenced(all, road, ground, fences, drops, bridges, rail, edge - 0.35, (s, far) => gates.some((g) => Math.abs(g - s) < far));
  else if (drops) for (const way of [-1, 1]) {
    // No wall of one or two pieces, and no such gap.
    const deep = Array.from({ length: Math.floor((road.length - 6) / LOW.long) + 1 }, (_, k) => drops(3 + k * LOW.long, way));
    for (let k = 0, s = 3; k < deep.length; k++, s += LOW.long) {
      const side = way * (edge - 0.3), p = road.pointAt(s, side); if (bridges.some(([a, b]) => s > a - RUN - 3 && s < b + RUN + 3) || gates.some((g) => Math.abs(g - s) < 6) || deep.slice(Math.max(0, k - 2), k + 3).filter(Boolean).length < 3) continue;
      const a = road.pointAt(s - LOW.long / 2, side), b = road.pointAt(s + LOW.long / 2, side); if ([a, p, b].some((q) => road.locate(q.x, q.z).far < edge - 0.6)) continue; all.push({ id: all.length, kind: 'rail', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, ax: (b.x - a.x) / 2, az: (b.z - a.z) / 2, r: thin, top: ground.height(p.x, p.z) + LOW.high, s, side, n: n++, way: 'left' });
    }
  }
  if (cut) for (const way of [-1, 1]) for (let s = 0, k = 0; s + PIECE <= road.length; s += PIECE) {
    // A piece runs along the foot of the wall, which is where a car touches it.
    const h = Math.min(cut.high(s, way), cut.high(s + PIECE, way)) || Math.max(cut.high(s, way), cut.high(s + PIECE, way)) / 2; if (h < LEAST / 2) continue;
    const a = road.pointAt(s, way * (cut.face(s, way) + SNOW)), b = road.pointAt(s + PIECE, way * (cut.face(s + PIECE, way) + SNOW)); all.push({ id: all.length, kind: 'snow', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, ax: (b.x - a.x) / 2, az: (b.z - a.z) / 2, r: SNOW, top: level!(s + PIECE / 2) + h, s: s + PIECE / 2, side: way * (cut.face(s + PIECE / 2, way) + SNOW), n: k++, way: 'left' });
  }
  // Guard stones, set by hand: no two are as large, as far apart or as straight in the row.
  if (guards) { const stood: number[][] = []; for (const [from, to, way] of guards) for (let k = Math.ceil(from / GUARD.every); k * GUARD.every < to; k++) { const s = k * GUARD.every + (some(k, 50 + way) - 0.5) * 0.7, p = road.pointAt(s, way * (edge + 0.42 + (some(k, 52 + way) - 0.5) * 0.16)); if (s < 8 || s > road.length - 8 || gates.some((g) => Math.abs(g - s) < 2.5) || stood.some(([a, b]) => Math.hypot(a! - p.x, b! - p.z) < 1.1)) continue; stood.push([p.x, p.z]); all.push({ id: all.length, kind: 'guard', x: p.x, z: p.z, ax: 0, az: 0, r: GUARD.r * (0.85 + 0.35 * some(k, 54 + way)), top: ground.height(p.x, p.z) + GUARD.high * (0.75 + 0.5 * some(k, 56 + way)), s, side: way * (edge + 0.42), n: n++, way: 'left' }); } }
  if (tunnel) walls(road, tunnel, (x, z, ax, az, r, high, s, side) => all.push({ id: all.length, kind: 'wall', x, z, ax, az, r, top: ground.height(x, z) + high, s, side, n: n++, way: 'left' }));
  // The closed gate at the end of the road.
  if (shut) { const s = road.length - 2, p = road.pointAt(s); all.push({ id: all.length, kind: 'wall', x: p.x, z: p.z, ax: -p.tz * 7.5, az: p.tx * 7.5, r: 0.3, top: ground.height(p.x, p.z) + 6, s, side: 0, n: n++, way: 'left' }); }
  return new Solid(join(all, (b) => b.kind === 'rail' || b.kind === 'wall' || b.kind === 'snow'));
}

/** Guard stones, walls of concrete and railings where the register has them. Along a bridge and 24 m before and after it runs a railing where the register has nothing else, and elsewhere stand stones where the land drops away. */
function fenced(all: Body[], road: Road, ground: Pick<Ground, 'height'>, fences: NonNullable<Places['fences']>, drops: NonNullable<Places['drops']>, bridges: Places['bridges'], rail: number, side: number, gate: (s: number, far: number) => boolean) {
  const L = LOW.long, many = Math.floor((road.length - 6) / L), toBridge = (s: number) => Math.min(Infinity, ...bridges.map(([a, b]) => Math.max(a - s, s - b))), out = (s: number) => rail + (side - rail) * smooth(2, 22, toBridge(s)); let n = 0;
  for (const way of [-1, 1]) {
    const deep = Array.from({ length: many + 1 }, (_, k) => drops(3 + (k + 0.5) * L, way)), made = Array.from({ length: many }, (_, k) => { const s = 3 + (k + 0.5) * L, near = toBridge(s); return near < 2 ? 'steel' : fences.find(([a, b, w]) => w === way && s >= a - 1 && s <= b + 1)?.[3] ?? (near < 24 ? 'steel' : deep.slice(Math.max(0, k - 2), k + 3).filter(Boolean).length > 2 ? 'stones' : null); });
    const clear = (x: number, z: number, s: number) => road.locate(x, z).far > out(s) - 0.3;
    made.forEach((kind, k) => {
      const s = 3 + k * L, a = road.pointAt(s, way * out(s)), b = road.pointAt(s + L, way * out(s + L)), middle = s + L / 2; if (!kind || kind === 'stones' || gate(middle, 6) || !clear(a.x, a.z, s) || !clear(b.x, b.z, s + L)) return;
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2; all.push({ id: all.length, kind: 'rail', made: kind, x, z, ax: (b.x - a.x) / 2, az: (b.z - a.z) / 2, r: kind === 'steel' ? STEEL.r : CONCRETE.half, top: ground.height(x, z) + (kind === 'steel' ? STEEL.high : CONCRETE.high), s: middle, side: way * out(middle), n: n++, way: 'left' });
    });
    // Blocks of rock, no two as large or as straight in the row, so close together that no car fits between them.
    for (let k = 0; k * BLOCK.every < many * L; k++) {
      const s = 3 + (k + 0.5 + (some(k, 60 + way) - 0.5) * 0.3) * BLOCK.every; if (made[Math.floor((s - 3) / L)] !== 'stones' || gate(s, 4)) continue;
      const at = out(s) + (some(k, 62 + way) - 0.5) * 0.14, p = road.pointAt(s, way * at); if (!clear(p.x, p.z, s)) continue;
      all.push({ id: all.length, kind: 'guard', x: p.x, z: p.z, ax: 0, az: 0, r: BLOCK.r * (0.82 + 0.36 * some(k, 64 + way)), top: ground.height(p.x, p.z) + BLOCK.high * (0.72 + 0.5 * some(k, 66 + way)), s, side: way * at, n: n++, way: 'left' });
    }
    for (const s of bridges.flatMap(([a, b]) => [a - 1, b + 1])) { const at = rail + PILLAR.half - STEEL.r, p = road.pointAt(s, way * at); all.push({ id: all.length, kind: 'guard', made: 'pillar', x: p.x, z: p.z, ax: 0, az: 0, r: PILLAR.half, top: ground.height(p.x, p.z) + PILLAR.high, s, side: way * at, n: n++, way: 'left' }); }
  }
}

/** The walls of a tunnel and of the cavern in it, the pillar, and the barriers before the closed tunnel. */
function walls(road: Road, { from, to, hood, cavern, dug }: NonNullable<Places['tunnel']>, add: (x: number, z: number, ax: number, az: number, r: number, high: number, s: number, side: number) => void) {
  const { arm: ARM, bore: BORE, hood: HOOD } = cavern, CAVE = cavern, THICK = 0.3, BOX = cavern.block + 2, near = (x: number, z: number) => Math.max(Math.abs(x - CAVE.x), Math.abs(z - CAVE.z)) < BOX, long = 4;
  for (let s = from; s < to; s += long) for (const way of [-1, 1]) { const side = way * (BORE + THICK), a = road.pointAt(s, side), b = road.pointAt(Math.min(to, s + long), side); if (!near(a.x, a.z) || !near(b.x, b.z)) add((a.x + b.x) / 2, (a.z + b.z) / 2, (b.x - a.x) / 2, (b.z - a.z) / 2, THICK, 7, s + long / 2, side); }
  // Where the tunnels run into the cavern the wall is the line at which nothing was dug any more, found square by square.
  const edge = (x: number, z: number) => dug(x, z) - THICK, cut = (p: readonly [number, number, number], q: readonly [number, number, number]) => { const u = p[2] / (p[2] - q[2]); return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u] as const; };
  for (let i = -BOX; i < BOX; i += 2) for (let j = -BOX; j < BOX; j += 2) {
    const c = ([[0, 0], [2, 0], [2, 2], [0, 2]] as const).map(([a, b]) => { const x = CAVE.x + i + a, z = CAVE.z + j + b; return [x, z, edge(x, z)] as const; }), ends = c.flatMap((p, k) => { const q = c[(k + 1) % 4]!; return p[2] < 0 !== q[2] < 0 ? [cut(p, q)] : []; });
    for (let k = 0; k + 1 < ends.length; k += 2) { const [p, q] = [ends[k]!, ends[k + 1]!], x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, { s, side } = road.locate(x, z); add(x, z, (q[0] - p[0]) / 2, (q[1] - p[1]) / 2, THICK, 7, s, side); }
  }
  // The concrete on both sides of each mouth.
  for (const s of [from, to]) for (const way of [-1, 1]) { const side = way * (BORE + 4.6), p = road.pointAt(s, side); add(p.x, p.z, -p.tz * 4, p.tx * 4, THICK, 7, s, side); }
  if (hood) for (const way of [-1, 1]) { const side = way * (HOOD.wide + THICK), a = road.pointAt(to, side), b = road.pointAt(to + hood, side); add((a.x + b.x) / 2, (a.z + b.z) / 2, (b.x - a.x) / 2, (b.z - a.z) / 2, THICK, 7, to + hood / 2, side); }
  // The signs at the end of the first tunnel: the post on the left at which one keeps right, and that on the right.
  let s = from; while (Math.hypot(road.pointAt(s).x - CAVE.x, road.pointAt(s).z - CAVE.z) > CAVE.r + 4) s++;
  if (cavern.posts) for (const [x, z] of cavern.posts) { const q = road.locate(x, z); add(x, z, 0, 0, 0.12, 3, q.s, q.side); } else for (const side of [-4.7, 4.9]) { const p = road.pointAt(s, side); add(p.x, p.z, 0, 0, 0.12, 3, s, side); }
  const at = road.locate(CAVE.x, CAVE.z); add(CAVE.x, CAVE.z, 0, 0, CAVE.foot, 9, at.s, at.side);
  const x = CAVE.x + ARM.tx * ARM.bar, z = CAVE.z + ARM.tz * ARM.bar, p = road.locate(x, z); add(x, z, -ARM.tz * (BORE + 2), ARM.tx * (BORE + 2), 0.35, 1, p.s, p.side);
}

/** A blow softer than this, in metres a second, is no blow: the car leans against something. Nobody hears or sees it. */
export const SOFT = 0.6;
/** What the car hit in a step. */
export type Blow = Hit<Body>;
/** Lets the car hit what it touches. `down` has the numbers of what has fallen, and gets those that fall now. */
export const strike = (solid: Solid, c: Car, down: number[]): Blow | null => hit(solid, RALLY_CAR, c, down, (b) => FALLS[b.kind]);
