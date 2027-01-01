/** Many small things that fly, moved on the graphics card. New ones take the place of the oldest. */
import { Vector4 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { Break, exp, float, Fn, hash, If, instanceIndex, instancedArray, int, Loop, max, min, mix, select, sin, uniform, uniformArray, vec3, vec4 } from 'three/tsl';
import type { Burst } from './powder.ts';
import { particleCapacity, emissionCount, nextParticleSeed } from './swarm-input.ts';
import type { Snowfield, Vec2, Vec3, Vec4 } from './snowfield.ts';

export interface Habit {
  count: number; /** How many there may be without WebGPU. */ fewer: number;
  /** How strongly the air holds them, from the lightest to the heaviest, and how they fall. */ drag: readonly [number, number]; fall: readonly [number, number];
  /** How much eddies in the air carry them about, in metres a second. */ eddy: number;
  /** What they do on the ground: `drift` over it, `stick` to it, or `bounce` once and lie. */ ground: 'drift' | 'stick' | 'bounce';
}
/** Bursts in one frame, and numbers for each: [place, end of its row], [speed, seconds], [width, wildness, size, heavy], [the way it came since the last frame, share of the speed]. */
const BURSTS = 72, PARTS = 4;

export class Swarm {
  /** Place and age; speed and life; size, side of the cloud (-1 to 1), chance (0 to 1), how far it has turned. A life of 0 is nothing. */
  readonly a: Vec4; readonly b: Vec4; readonly c: Vec4;
  readonly count: number;
  private readonly list = Array.from({ length: BURSTS * PARTS }, () => new Vector4());
  private readonly first = uniform(0, 'uint'); private readonly fresh = uniform(0, 'uint'); private readonly room = uniform(1, 'uint'); private readonly lot = uniform(0, 'uint');
  private readonly dt = uniform(0); private readonly time = uniform(0);
  private readonly work; private seed: number; private next = 0; private rows = 0; private born = 0; private readonly most: number; /** When the last one has gone, on the clock of `clock`. */ private until = -1; private clock = 0; private begun = false;
  /** What came in one frame, the oldest first: how many, and when the last of them has gone. They lie in one row, so on WebGPU only that row is moved and drawn. */
  private readonly rowsAlive: { n: number; until: number }[] = []; private alive = 0; private last = -1; private readonly oldest = uniform(0, 'uint'); private readonly whole: boolean;

  /** `whole`: without WebGPU, all are moved and drawn each time. */
  constructor(habit: Habit, { land, sun, wind: blows }: Snowfield, whole: boolean, seed = habit.count) {
    this.whole = whole; this.seed = seed >>> 0; const count = this.count = this.most = particleCapacity(habit.count, habit.fewer, whole), A = instancedArray(count, 'vec4'), B = instancedArray(count, 'vec4'), C = instancedArray(count, 'vec4');
    const place = instanceIndex.add(this.oldest).mod(this.room);
    [this.a, this.b, this.c] = [A, B, C].map((s) => (whole ? s.toAttribute() : s.element(place))) as unknown as [Vec4, Vec4, Vec4];
    const all = uniformArray(this.list, 'vec4'), burst = (n: unknown) => all.element(n as never) as unknown as Vec4, { dt, time } = this, [light, heavy] = habit.drag, [slow, fast] = habit.fall;
    this.work = Fn(() => {
      const own = whole ? instanceIndex : instanceIndex.add(this.oldest).mod(this.room).toVar(), a = A.element(own).toVar(), b = B.element(own).toVar(), c = C.element(own).toVar();
      const place = own.add(this.room).sub(this.first).mod(this.room).toVar();
      If(place.lessThan(this.fresh), () => {
        const n = int(0).toVar();
        Loop(BURSTS, ({ i }) => { n.assign(i); If(float(place).lessThan(burst(i.mul(PARTS)).w), () => { Break(); }); });
        const row = n.mul(PARTS).toVar(), at = burst(row).toVar(), v = burst(row.add(1)).toVar(), w = burst(row.add(2)).toVar(), from = burst(row.add(3)).toVar();
        let k = 0; const chance = () => hash(own.mul(16).add(++k).add(this.lot)), ball = () => vec3(chance(), chance(), chance()).mul(2).sub(1) as unknown as Vec3;
        // Born anywhere on the way since the last frame, and flying since then.
        const late = chance().toVar(), way = ball().toVar(), off = ball().toVar(), size = chance().toVar();
        // Not a round cloud: some hardly leave the ground and a few fly far.
        const speed = v.xyz.mul(chance().mul(0.75).add(0.45)).add(way.mul(w.y).mul(chance().mul(0.8).add(0.3))).toVar();
        a.assign(vec4(at.xyz.sub(from.xyz.mul(late)).add(off.mul(vec3(1, 0.5, 1)).mul(w.x)).add(speed.mul(late).mul(dt)), late.mul(dt)));
        b.assign(vec4(speed, v.w.mul(chance().mul(0.8).add(0.5))));
        const near = way.mul(0.75).add(off.mul(0.25)).toVar();
        c.assign(vec4(w.z.mul(size.mul(size).mul(size).mul(1.25).add(0.5)), near.dot(vec3(sun.x, sun.y, sun.z)).clamp(-1, 1), chance(), select(w.w.greaterThan(0.5), -1, chance())));
      }).ElseIf(a.w.lessThan(b.w), () => {
        a.w.addAssign(dt);
        // Chips are ice: heavier than any flake. They are marked by a turn below zero.
        const weight = select(c.w.lessThan(0), 1.5, c.z).toVar(), hold = mix(light, heavy, weight).max(0.3), ground = land(a.xz as unknown as Vec2).x.toVar(), high = a.y.sub(ground).toVar();
        // Streams that turn into each other without gathering anywhere, as no part of them depends on its own direction.
        const p = a.xyz, q = (f: number, s: number) => vec3(sin(p.y.mul(f).add(p.z.mul(f * 0.8)).add(time.mul(s))), sin(p.z.mul(f * 0.9).add(p.x.mul(f * 0.7)).sub(time.mul(s * 0.8))).mul(0.55), sin(p.x.mul(f * 0.85).add(p.y.mul(f * 1.1)).add(time.mul(s * 1.2))));
        const wind = float(blows.speed).mul(min(max(high, 0).mul(0.55).add(0.25), 1.3)), air = vec3(blows.x, 0, blows.z).mul(wind).add(q(1.1, 1.3).add(q(2.9, 2.3).mul(0.6)).mul(habit.eddy)).toVar();
        const v = air.add(b.xyz.sub(air).mul(exp(hold.mul(dt).negate()))).toVar(); v.y.subAssign(mix(slow, fast, weight).mul(dt));
        const to = a.xyz.add(v.mul(dt)).toVar(), under = land(to.xz as unknown as Vec2).toVar();
        if (habit.ground === 'drift') {
          const least = under.x.add(c.x.mul(0.3)).toVar();
          If(to.y.lessThan(least), () => { to.y.assign(least); v.y.assign(max(v.y, 0)); v.xz.mulAssign(exp(dt.mul(-1.6))); });
          c.w.addAssign(dt.mul(c.z.sub(0.5)).mul(1.4));
        } else if (habit.ground === 'stick') {
          If(to.y.lessThan(under.x.add(0.012)), () => {
            to.y.assign(under.x.add(0.012));
            If(c.w.lessThan(0).and(v.y.lessThan(-1)), () => { v.assign(vec3(v.x.mul(0.6), v.y.mul(-0.32), v.z.mul(0.6))); }).Else(() => { v.assign(vec3(0)); a.w.assign(max(a.w, b.w.sub(0.12))); });
          });
        } else {
          const least = under.x.add(c.x.mul(0.22)).toVar(), flying = to.y.greaterThan(least.add(0.03)).toVar();
          If(to.y.lessThan(least), () => {
            to.y.assign(least);
            // Snow swallows most of the fall; on ice they slide on.
            If(v.y.lessThan(-1.5), () => { v.assign(vec3(v.x.mul(0.45), v.y.mul(-0.26), v.z.mul(0.45))); }).Else(() => { v.assign(vec3(v.x, 0, v.z).mul(exp(dt.mul(mix(-14, -1.1, under.z))))); });
          });
          c.w.addAssign(select(flying, dt.mul(c.z.mul(9).add(5)), 0));
        }
        a.xyz.assign(to); b.xyz.assign(v);
      });
      A.element(own).assign(a); B.element(own).assign(b); C.element(own).assign(c);
    })().compute(count);
  }
  /** Adds `n` new ones. `came` is the way of their source since the last frame. */
  add(n: number, { x, y, z, vx, vy, vz, wide, wild, size, life }: Burst, came: { x: number; y: number; z: number }, icy = false) {
    if (this.rows >= BURSTS || ![x, y, z, vx, vy, vz, wide, wild, size, life, came.x, came.y, came.z].every(Number.isFinite) || life <= 0 || size <= 0 || wide < 0 || wild < 0) return;
    n = emissionCount(n, this.most - this.born); if (n === 0) return;
    this.born += n; const r = this.rows++ * PARTS, l = this.list;
    l[r]!.set(x, y, z, this.born); l[r + 1]!.set(vx, vy, vz, life); l[r + 2]!.set(wide, wild, size, icy ? 1 : 0); l[r + 3]!.set(came.x, came.y, came.z, 0);
    const ends = this.clock + life * 1.3 + 0.1; this.until = Math.max(this.until, ends); this.last = Math.max(this.last, ends);
  }
  /** Whether anything still flies or lies there. */
  get busy() { return this.born > 0 || this.clock < this.until; }
  /** How many there are to draw. One that is not alive has no size; it only keeps the drawing itself ready. */
  get shown() { return this.whole ? (this.clock < this.until ? this.most : 1) : Math.max(1, this.alive); }
  /** Moves everything on by `seconds`. */
  move(renderer: WebGPURenderer, time: number, seconds: number) {
    if (!Number.isFinite(time) || !Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid particle frame time');
    if (!this.begun) { this.room.value = this.most; }
    // The first time it only gets the program ready, so nothing waits when the race begins.
    else if (!seconds || !this.busy) { this.clock += seconds; if (!this.busy) { this.rowsAlive.length = 0; this.alive = 0; } return; }
    if (!seconds && this.born) return;
    this.begun = true; this.clock += seconds;
    this.first.value = this.next; this.fresh.value = this.born; if (this.born) { this.seed = nextParticleSeed(this.seed); this.lot.value = this.seed; } this.dt.value = seconds; this.time.value = time;
    if (this.whole) renderer.compute(this.work);
    else {
      const row = this.rowsAlive, drop = (n: number) => { row[0]!.n -= n; this.alive -= n; if (!row[0]!.n) row.shift(); };
      while (row.length && row[0]!.until < this.clock) drop(row[0]!.n);
      while (this.alive + this.born > this.most) drop(Math.min(row[0]!.n, this.alive + this.born - this.most));
      this.oldest.value = (this.next + this.most - this.alive) % this.most;
      if (this.born) { row.push({ n: this.born, until: this.last }); this.alive += this.born; this.last = -1; }
      (this.work as unknown as { dispatchSize: number }).dispatchSize = Math.max(1, this.alive); renderer.compute(this.work);
    }
    this.next = (this.next + this.born) % this.most; this.born = this.rows = 0;
  }
}
