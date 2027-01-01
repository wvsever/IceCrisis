/**
 * What stands beside the road, and what happens to a car that hits it. One list for the rules and for the picture, so what is seen is what is hit. Pure.
 * Heaps of ice and the gates stop a car. Poles, signs and cloths fall over and lie there for the rest of the run.
 */
import { harmed, RALLY_CAR, type Car } from '../../../../arctic-engine/sim/car.ts';
import type { Ground } from '../../../../arctic-engine/sim/ground.ts';
import type { Note } from '../../../../arctic-engine/sim/pace-notes.ts';
import type { Road } from '../../../../arctic-engine/sim/road.ts';

export type Kind = 'pole' | 'arrow' | 'cloth' | 'ice' | 'gate';
/** A stretch from (x - ax, z - az) to (x + ax, z + az), `r` metres thick all round and up to the height `top`. */
export interface Body { readonly id: number; readonly kind: Kind; readonly x: number; readonly z: number; readonly ax: number; readonly az: number; readonly r: number; readonly top: number; /** Place on the stage, and metres to the right of the road. */ readonly s: number; readonly side: number; /** Counts the bodies of a kind, and for signs the way they point. */ readonly n: number; readonly way: 'left' | 'right' }
/** What falls over: the share of its speed that the car loses, and how hard that counts for what breaks. */
const FALLS: Partial<Record<Kind, readonly [loses: number, counts: number]>> = { pole: [0.008, 0.03], cloth: [0.02, 0.03], arrow: [0.04, 0.13] };
export const falls = (b: Body) => b.kind in FALLS;
/** The outline of the car: half its width, and from its tail to its nose. */
const HALF = 0.88, TAIL = -1.93, NOSE = 1.98;
/** How it bounces off, how much rubs, and how high over the middle of the mass it is struck: below zero, so a car that slides into ice sideways trips over it. */
const BOUNCE = 0.18, RUB = 0.35, LOW = -0.22;
/** Height of a heap of ice for each metre of its radius. */
export const HEAP = 1.5;
const SQUARE = 16;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** A little chance that is always the same. */
const some = (n: number, salt: number) => { let h = Math.imul(n + 1, 374761393) ^ Math.imul(salt + 1, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Solid {
  readonly all: readonly Body[]; private readonly squares = new Map<number, Body[]>();
  constructor(all: readonly Body[]) {
    this.all = all; for (const b of all) { const reach = Math.hypot(b.ax, b.az) + b.r + 2.3; for (let i = Math.floor((b.x - reach) / SQUARE); i <= Math.floor((b.x + reach) / SQUARE); i++) for (let j = Math.floor((b.z - reach) / SQUARE); j <= Math.floor((b.z + reach) / SQUARE); j++) { const k = key(i, j), had = this.squares.get(k); if (had) had.push(b); else this.squares.set(k, [b]); } }
  }
  /** All that a car at this place might touch. */
  near(x: number, z: number): readonly Body[] { return this.squares.get(key(Math.floor(x / SQUARE), Math.floor(z / SQUARE))) ?? []; }
}
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

export interface Places { road: Road; ground: Pick<Ground, 'height'>; notes: readonly Note[]; /** Metres from the middle of the road to the foot of its bank. */ edge: number; start: number; splits: readonly number[]; finish: number }
/** Everything beside the road. */
export function solidOf({ road, ground, notes, edge, start, splits, finish }: Places): Solid {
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
    if (near.far < edge + 0.9 + r || gates.some((g) => Math.abs(g - s) < 12) || all.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.r + r + (falls(b) ? 0.8 : 1.5))) return; add('ice', s, side, r, HEAP * r, heaps++);
  };
  sharp.forEach((n, k) => { const out = n.way === 'left' ? 1 : -1; for (const [m, part] of [0.35, 0.62, 0.9].entries()) heap(n.from + (n.to - n.from) * part + some(k, m) * 4, out * (edge + 5 + some(k, m + 10) * 2.5), 1.2 + some(k, m + 20) * 0.5); if (k % 3 === 1) heap((n.from + n.to) / 2, -out * (edge + 2.9), 1.3); });
  for (let s = 90, k = 0; s < finish; s += 62, k++) heap(s + some(k, 30) * 30, (some(k, 31) < 0.5 ? -1 : 1) * (edge + 4.2 + some(k, 32) * 9), 1.1 + some(k, 33) * 0.7);
  return new Solid(all);
}

/** What the car hit in a step, and how hard, in metres a second. */
export interface Blow { readonly body: Body; readonly hard: number; readonly x: number; readonly y: number; readonly z: number }
/** Lets the car hit what it touches. `down` has the numbers of what has fallen, and gets those that fall now. Gives the hardest blow. */
export function strike(solid: Solid, c: Car, down: number[]): Blow | null {
  let most: Blow | null = null;
  for (const b of solid.near(c.x, c.z)) {
    if (c.y - 0.35 > b.top || down.includes(b.id)) continue;
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw);
    // In the axes of the car: to the right and ahead. The nearest places of the two are found by going to and fro between them.
    const dx = b.x - c.x, dz = b.z - c.z, mr = dz * s - dx * k, mf = dx * s + dz * k, er = b.az * s - b.ax * k, ef = b.ax * s + b.az * k, long = er * er + ef * ef;
    let t = long ? clamp(-(mr * er + mf * ef) / long, -1, 1) : 0, pr = 0, pf = 0, br = 0, bf = 0;
    for (let n = 0; n < (long ? 4 : 1); n++) { br = mr + er * t; bf = mf + ef * t; pr = clamp(br, -HALF, HALF); pf = clamp(bf, TAIL, NOSE); if (long) t = clamp(((pr - mr) * er + (pf - mf) * ef) / long, -1, 1); }
    let nr = pr - br, nf = pf - bf, far = Math.hypot(nr, nf), deep = b.r - far; if (deep <= 0) continue;
    // Its middle already lies inside the outline: out by the nearest side.
    if (far < 1e-6) { const sides = [HALF - br, br + HALF, NOSE - bf, bf - TAIL], out = sides.indexOf(Math.min(...sides)); nr = [-1, 1, 0, 0][out]!; nf = [0, 0, -1, 1][out]!; deep = b.r + sides[out]!; far = 1; } nr /= far; nf /= far;
    const { mass, inertia } = RALLY_CAR, ahead = c.vx * s + c.vz * k, right = c.vz * s - c.vx * k;
    // A turn to the left moves what lies ahead to the left and what lies to the right ahead.
    const vr = right - c.wy * pf, vf = ahead + c.wy * pr, into = -(vr * nr + vf * nf), x = c.x - k * pr + s * pf, z = c.z + s * pr + k * pf, fall = FALLS[b.kind];
    if (fall) { down.push(b.id); const hard = Math.max(0, into); c.vx *= 1 - fall[0]; c.vz *= 1 - fall[0]; harmed(c, hard * fall[1], pr, pf); if (!most || hard * fall[1] > most.hard) most = { body: b, hard: hard * fall[1], x, y: c.y, z }; continue; }
    const back = Math.min(deep, 0.25); let jr = 0, jf = 0;
    if (into > 0) {
      const turns = (a: number, f: number) => pr * f - pf * a, tn = turns(nr, nf), j = ((1 + (into > 1 ? BOUNCE : 0)) * into) / (1 / mass + (tn * tn) / inertia.yaw), tr = -nf, tf = nr, slip = vr * tr + vf * tf, tt = turns(tr, tf), rub = clamp(-slip / (1 / mass + (tt * tt) / inertia.yaw), -RUB * j, RUB * j);
      jr = nr * j + tr * rub; jf = nf * j + tf * rub; c.wy += turns(jr, jf) / inertia.yaw; c.wr += (jr * LOW) / inertia.roll; c.wp -= (jf * LOW * 0.5) / inertia.pitch;
      const hard = j / mass; harmed(c, hard, pr, pf); if (!most || hard > most.hard) most = { body: b, hard, x, y: c.y, z };
    }
    const ur = nr * back, uf = nf * back; c.x += -k * ur + s * uf; c.z += s * ur + k * uf; c.vx += (-k * jr + s * jf) / mass; c.vz += (s * jr + k * jf) / mass;
  }
  return most;
}
