/**
 * What stands still, and what happens to a car that hits it. Pure. What is solid stops the car and turns it; what falls costs it some speed and lies there from then on.
 * A game makes one list for its rules and for its picture, so that what is seen is what is hit.
 */
import { harmed, type Car, type CarSpec } from './car.ts';

/** A stretch from (x - ax, z - az) to (x + ax, z + az), `r` metres thick all round and up to the height `top`. */
export interface Body { readonly id: number; readonly x: number; readonly z: number; readonly ax: number; readonly az: number; readonly r: number; readonly top: number }
/** What falls over: the share of its speed that the car loses, and how hard that counts for what breaks. */
export type Fall = readonly [loses: number, counts: number];
/** How it bounces off, how much rubs, and how high over the middle of the mass it is struck: below zero, so a car that slides into ice sideways trips over it. */
const BOUNCE = 0.18, RUB = 0.35, LOW = -0.22;
const SQUARE = 16;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

/** Finds what is near a place. `far`: from the middle of the mass to the farthest corner of the largest car. */
export class Solid<B extends Body = Body> {
  readonly all: readonly B[]; private readonly squares = new Map<number, B[]>();
  constructor(all: readonly B[], far = 2.3) {
    this.all = all; for (const b of all) { const reach = Math.hypot(b.ax, b.az) + b.r + far; for (let i = Math.floor((b.x - reach) / SQUARE); i <= Math.floor((b.x + reach) / SQUARE); i++) for (let j = Math.floor((b.z - reach) / SQUARE); j <= Math.floor((b.z + reach) / SQUARE); j++) { const k = key(i, j), had = this.squares.get(k); if (had) had.push(b); else this.squares.set(k, [b]); } }
  }
  /** All that a car at this place might touch. */
  near(x: number, z: number): readonly B[] { return this.squares.get(key(Math.floor(x / SQUARE), Math.floor(z / SQUARE))) ?? []; }
}


/** What the car hit in a step, how hard that counts, and how fast it came, both in metres a second. */
export interface Blow<B extends Body = Body> { readonly body: B; readonly hard: number; readonly fast: number; readonly x: number; readonly y: number; readonly z: number }
/** Lets the car hit what it touches. `falls` says which bodies give way. `down` has the numbers of what has fallen, and gets those that fall now. Gives the hardest blow. */
export function strike<B extends Body>(solid: Solid<B>, spec: CarSpec, c: Car, down: number[], falls: (body: B) => Fall | undefined = () => undefined): Blow<B> | null {
  let most: Blow<B> | null = null; const { half: HALF, tail: TAIL, nose: NOSE } = spec.body;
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
    const { mass, inertia } = spec, ahead = c.vx * s + c.vz * k, right = c.vz * s - c.vx * k;
    // A turn to the left moves what lies ahead to the left and what lies to the right ahead.
    const vr = right - c.wy * pf, vf = ahead + c.wy * pr, into = -(vr * nr + vf * nf), x = c.x - k * pr + s * pf, z = c.z + s * pr + k * pf, fall = falls(b);
    if (fall) { down.push(b.id); const hard = Math.max(0, into); c.vx *= 1 - fall[0]; c.vz *= 1 - fall[0]; harmed(c, hard * fall[1], pr, pf); if (!most || hard * fall[1] > most.hard) most = { body: b, hard: hard * fall[1], fast: hard, x, y: c.y, z }; continue; }
    const back = Math.min(deep, 0.25); let jr = 0, jf = 0;
    if (into > 0) {
      const turns = (a: number, f: number) => pr * f - pf * a, tn = turns(nr, nf), j = ((1 + (into > 1 ? BOUNCE : 0)) * into) / (1 / mass + (tn * tn) / inertia.yaw), tr = -nf, tf = nr, slip = vr * tr + vf * tf, tt = turns(tr, tf), rub = clamp(-slip / (1 / mass + (tt * tt) / inertia.yaw), -RUB * j, RUB * j);
      jr = nr * j + tr * rub; jf = nf * j + tf * rub; c.wy += turns(jr, jf) / inertia.yaw; c.wr += (jr * LOW) / inertia.roll; c.wp -= (jf * LOW * 0.5) / inertia.pitch;
      const hard = j / mass; harmed(c, hard, pr, pf); if (!most || hard > most.hard) most = { body: b, hard, fast: into, x, y: c.y, z };
    }
    const ur = nr * back, uf = nf * back; c.x += -k * ur + s * uf; c.z += s * ur + k * uf; c.vx += (-k * jr + s * jf) / mass; c.vz += (s * jr + k * jf) / mass;
  }
  return most;
}
