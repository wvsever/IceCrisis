/**
 * What stands still, and what happens to a car that hits it. Pure. What is solid stops the car and turns it; what falls costs it some speed and lies there from then on.
 * A game makes one list for its rules and for its picture, so that what is seen is what is hit.
 */
import { harmed, type Car, type CarSpec } from './car.ts';

/** A stretch from (x - ax, z - az) to (x + ax, z + az), `r` metres thick all round and up to the height `top`. */
export interface Body { readonly id: number; readonly x: number; readonly z: number; readonly ax: number; readonly az: number; readonly r: number; readonly top: number; /** Whether the next piece of a wall goes on at each end, the first at (x - ax, z - az). A car slides along such a wall and does not catch on its pieces. */ readonly joined?: readonly [boolean, boolean] }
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


/** Finds which of these pieces go on in one another. */
export function join<B extends Body>(all: readonly B[], is: (body: B) => boolean, gap = 0.5): B[] {
  const ends = new Map<number, [x: number, z: number, id: number][]>(), at = (x: number, z: number) => key(Math.floor(x), Math.floor(z)), long = (b: B) => is(b) && Math.hypot(b.ax, b.az) > 0.5;
  for (const b of all) if (long(b)) for (const e of [-1, 1]) { const x = b.x + b.ax * e, z = b.z + b.az * e, k = at(x, z), had = ends.get(k); if (had) had.push([x, z, b.id]); else ends.set(k, [[x, z, b.id]]); }
  const met = (x: number, z: number, id: number) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (ends.get(at(x + i, z + j))?.some((e) => e[2] !== id && Math.hypot(e[0] - x, e[1] - z) < gap)) return true; return false; };
  return all.map((b) => { if (!long(b)) return b; const joined = [met(b.x - b.ax, b.z - b.az, b.id), met(b.x + b.ax, b.z + b.az, b.id)] as const; return joined[0] || joined[1] ? { ...b, joined } : b; });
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
    const mid = long ? -(mr * er + mf * ef) / long : 0; let pr = 0, pf = 0, nr = 0, nf = 0, deep = 0;
    if (b.joined && (b.joined[0] || mid >= -1) && (b.joined[1] || mid <= 1)) {
      // A wall pushes straight away from itself, at the corner of the car that is farthest in it.
      const l = Math.sqrt(long), side = mr * -ef + mf * er > 0 ? 1 : -1; nr = (ef / l) * side; nf = (-er / l) * side;
      // Only what lies before this piece counts, with a hand's breadth more, or a car could slip between two of them. The next piece has the rest.
      for (const a of [-HALF, HALF]) for (const f of [TAIL, NOSE]) { const d = b.r - ((a - mr) * nr + (f - mf) * nf); if (d > deep && Math.abs((a - mr) * er + (f - mf) * ef) <= long + 0.15 * l) { deep = d; pr = a; pf = f; } }
      if (deep <= 0) continue;
    } else {
      let t = clamp(mid, -1, 1), br = 0, bf = 0;
      for (let n = 0; n < (long ? 4 : 1); n++) { br = mr + er * t; bf = mf + ef * t; pr = clamp(br, -HALF, HALF); pf = clamp(bf, TAIL, NOSE); if (long) t = clamp(((pr - mr) * er + (pf - mf) * ef) / long, -1, 1); }
      nr = pr - br; nf = pf - bf; let far = Math.hypot(nr, nf); deep = b.r - far; if (deep <= 0) continue;
      // Its middle already lies inside the outline: out by the nearest side.
      if (far < 1e-6) { const sides = [HALF - br, br + HALF, NOSE - bf, bf - TAIL], out = sides.indexOf(Math.min(...sides)); nr = [-1, 1, 0, 0][out]!; nf = [0, 0, -1, 1][out]!; deep = b.r + sides[out]!; far = 1; } nr /= far; nf /= far;
    }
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
