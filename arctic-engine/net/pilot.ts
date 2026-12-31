import { turn } from '../core/angles.ts';
import type { StateMessage } from './protocol.ts';

/** How a game reads its messages and plays a tick ahead. */
export interface Model<W, T, S, B = void> { unpack(tick: number, rev: number, shapes: T, state: S): W; /** One tick; what it gives back comes out of `tick`. */ advance(world: W, keys: readonly number[]): B; /** Whoever moves, in a fixed order. */ walkers(world: W): readonly Pose[]; /** Someone who was drawn further off than this many metres jumps to the right place. */ far?: number }
export interface Pose { x: number; y: number; z: number; yaw: number }
/** More keys than this without an answer: the connection is gone, so the picture waits. */
const MOST = 60, SETTLE = 9, FAR = 6;
const poseOf = ({ x, y, z, yaw }: Pose): Pose => ({ x, y, z, yaw });

/**
 * Shows the game as it will be when the keys pressed now reach the server. Every message gives the
 * true state a moment ago; from there the same rules are played again with the keys it has not used yet. What was drawn
 * wrongly glides to the right place. Only movement is played ahead: who is out, rescued or fed is for the server to say.
 */
export class Pilot<W extends { tick: number }, T, S, B = void> {
  world: W | null = null; keys: number[] = [];
  /** Number of the player's own bear, or -1 for someone who watches. */ readonly mine: number;
  private readonly model: Model<W, T, S, B>; private shapes: { rev: number; w: T } | null = null;
  private readonly pending: { seq: number; key: number }[] = []; private seq = 0; private outbox: number[] = [];
  private before: Pose[] = []; private off: Pose[] = []; private heard = 0; private minded = false;
  constructor(model: Model<W, T, S, B>, mine: number) { this.model = model; this.mine = mine; }

  shape(rev: number, w: T) { this.shapes = { rev, w }; }
  hear(m: StateMessage<S>) {
    // A state for other shapes cannot be read; the right one follows.
    if (!this.shapes || this.shapes.rev !== m.rev) return;
    this.heard = m.tick; this.minded = m.minded;
    const old = this.world, world = this.model.unpack(m.tick, m.rev, this.shapes.w, m.w); this.keys = [...m.keys];
    while (this.pending.length && this.pending[0]!.seq <= m.ack) this.pending.shift();
    if (this.mine >= 0) for (const p of this.pending) this.play(world, p.key);
    else if (old && old.tick - world.tick < 30) while (world.tick < old.tick - 1) this.play(world);
    this.world = world;
    const now = this.model.walkers(world), was = old ? this.model.walkers(old) : [];
    now.forEach((b, n) => {
      const o = was[n], a = this.before[n], off = this.off[n];
      if (!o || !a || !off) { this.before[n] = poseOf(b); this.off[n] = { x: 0, y: 0, z: 0, yaw: 0 }; return; }
      const dx = o.x - b.x, dy = o.y - b.y, dz = o.z - b.z; a.x -= dx; a.y -= dy; a.z -= dz; a.yaw -= o.yaw - b.yaw;
      if (Math.hypot(off.x + dx, off.z + dz) > (this.model.far ?? FAR)) { off.x = off.y = off.z = off.yaw = 0; return; }
      off.x += dx; off.y += dy; off.z += dz; off.yaw = turn(off.yaw + turn(o.yaw - b.yaw));
    });
  }
  /** One tick with this key. Null when the picture waits. */
  tick(key: number): B | null {
    if (!this.world || this.pending.length >= MOST || (this.mine < 0 && this.world.tick - this.heard >= MOST)) return null;
    this.before = this.model.walkers(this.world).map(poseOf);
    if (this.mine >= 0) { this.pending.push({ seq: ++this.seq, key }); this.outbox.push(key); }
    return this.play(this.world, key);
  }
  /** The keys that still have to be sent, once there are enough for a message. */
  post(): { seq: number; keys: number[] } | null { if (this.outbox.length < 3) return null; const keys = this.outbox; this.outbox = []; return { seq: this.seq, keys }; }
  /** The keys are numbered from the start again. */
  renew() { this.pending.length = 0; this.outbox = []; this.seq = 0; }
  /** Where to draw a bear, a part of a tick after the last but one. */
  pose(n: number, part: number): Pose {
    const b = this.model.walkers(this.world!)[n]!, a = this.before[n] ?? b, off = this.off[n] ?? { x: 0, y: 0, z: 0, yaw: 0 };
    return { x: a.x + (b.x - a.x) * part + off.x, y: a.y + (b.y - a.y) * part + off.y, z: a.z + (b.z - a.z) * part + off.z, yaw: a.yaw + turn(b.yaw - a.yaw) * part + off.yaw };
  }
  settle(seconds: number) { const k = Math.exp(-SETTLE * seconds); for (const o of this.off) if (o) { o.x *= k; o.y *= k; o.z *= k; o.yaw *= k; } }
  private play(world: W, key?: number) { if (key !== undefined && this.mine >= 0 && !(this.minded && !key)) this.keys[this.mine] = key; return this.model.advance(world, this.keys); }
}
