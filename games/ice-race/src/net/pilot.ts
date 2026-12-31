import type { FromServer } from './protocol.ts';
import type { Course } from '../sim/track.ts';
import { step, unpack, type Bump, type Race } from '../sim/race.ts';

type State = Extract<FromServer, { t: 'state' }>;
export interface Pose { x: number; y: number; z: number; yaw: number }

/** More keys than this without an answer: the connection is gone, so the picture waits. */
const MOST = 60;
const SETTLE = 9;
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Shows the race as it will be when the keys pressed now reach the server. Every message from the server gives the true state a moment ago;
 * from there the same rules are played again with the keys it has not used yet. What was drawn wrongly glides to the right place.
 */
export class Pilot {
  race: Race | null = null;
  /** The keys of everyone, as last heard. */
  keys: number[] = [];
  /** Number of the player's own boat, or -1 for someone who watches. */
  readonly mine: number;
  private readonly pending: { seq: number; key: number }[] = [];
  private seq = 0;
  private outbox: number[] = [];
  private before: Pose[] = [];
  private off: Pose[] = [];
  readonly course: Course;
  constructor(course: Course, mine: number) { this.course = course; this.mine = mine; }

  hear(state: State) {
    const old = this.race, race: Race = { course: this.course, tick: state.tick, boats: state.boats.map(unpack), fish: [...state.fish], seed: state.seed, great: [...state.great] };
    this.keys = [...state.keys];
    while (this.pending.length && this.pending[0]!.seq <= state.ack) this.pending.shift();
    if (this.mine >= 0) for (const p of this.pending) this.play(race, p.key);
    else if (old && old.tick - race.tick < 30) while (race.tick < old.tick - 1) this.play(race);
    this.race = race;
    if (!old) { this.before = race.boats.map(({ x, y, z, yaw }) => ({ x, y, z, yaw })); this.off = race.boats.map(() => ({ x: 0, y: 0, z: 0, yaw: 0 })); return; }
    race.boats.forEach((b, n) => {
      const o = old.boats[n]!, off = this.off[n]!, was = this.before[n]!, dx = o.x - b.x, dz = o.z - b.z, dy = o.y - b.y, yaw = turn(o.yaw - b.yaw);
      was.x -= dx; was.y -= dy; was.z -= dz; was.yaw -= o.yaw - b.yaw;
      if (Math.hypot(off.x + dx, off.z + dz) > 12) { off.x = off.y = off.z = off.yaw = 0; return; }
      off.x += dx; off.y += dy; off.z += dz; off.yaw = turn(off.yaw + yaw);
    });
  }

  /** One tick with these keys. Returns the bumps in it. */
  tick(key: number): Bump[] {
    if (!this.race || this.pending.length >= MOST) return [];
    this.before = this.race.boats.map(({ x, y, z, yaw }) => ({ x, y, z, yaw }));
    if (this.mine >= 0) { this.pending.push({ seq: ++this.seq, key }); this.outbox.push(key); }
    return this.play(this.race, key);
  }
  /** The keys that still have to be sent, once there are enough for a message. */
  post(): { seq: number; keys: number[] } | null {
    if (this.outbox.length < 3) return null;
    const keys = this.outbox; this.outbox = [];
    return { seq: this.seq, keys };
  }
  /** Where to draw a boat, a part of a tick after the last but one. */
  pose(n: number, part: number): Pose {
    const b = this.race!.boats[n]!, a = this.before[n]!, off = this.off[n]!;
    return { x: a.x + (b.x - a.x) * part + off.x, y: Math.max(0, a.y + (b.y - a.y) * part + off.y), z: a.z + (b.z - a.z) * part + off.z, yaw: a.yaw + (b.yaw - a.yaw) * part + off.yaw };
  }
  settle(seconds: number) { const k = Math.exp(-SETTLE * seconds); for (const o of this.off) { o.x *= k; o.y *= k; o.z *= k; o.yaw *= k; } }

  private play(race: Race, key?: number) { if (key !== undefined && this.mine >= 0) this.keys[this.mine] = key; return step(race, this.keys); }
}
