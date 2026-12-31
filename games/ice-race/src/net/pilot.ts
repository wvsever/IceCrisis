import { Pilot as Ahead, type Model, type Pose } from '../../../../arctic-engine/net/pilot.ts';
import type { FromServer } from './protocol.ts';
import type { Course } from '../sim/track.ts';
import { step, unpack, type Bump, type Race } from '../sim/race.ts';

export type { Pose };
type State = Extract<FromServer, { t: 'state' }>;
const MODEL: Model<Race, Course, State, Bump[]> = {
  unpack: (tick, _rev, course, s) => ({ course, tick, boats: s.boats.map(unpack), fish: [...s.fish], seed: s.seed, great: [...s.great] }),
  advance: step, walkers: (race) => race.boats, far: 12,
};

/** Shows the race as it will be when the keys pressed now reach the server: the prediction of the engine, for boats on one course. */
export class Pilot {
  /** Number of the player's own boat, or -1 for someone who watches. */ readonly mine: number; readonly course: Course;
  private readonly ahead: Ahead<Race, Course, State, Bump[]>;
  constructor(course: Course, mine: number) { this.course = course; this.mine = mine; this.ahead = new Ahead(MODEL, mine); this.ahead.shape(0, course); }
  get race() { return this.ahead.world; }
  /** The keys of everyone, as last heard. */
  get keys() { return this.ahead.keys; }
  hear(state: State) { this.ahead.hear({ t: 'state', tick: state.tick, ack: state.ack, rev: 0, keys: state.keys, minded: false, w: state }); }
  /** One tick with these keys. Returns the bumps in it. */
  tick(key: number): Bump[] { return this.ahead.tick(key) ?? []; }
  /** The keys that still have to be sent, once there are enough for a message. */
  post() { return this.ahead.post(); }
  /** Where to draw a boat, a part of a tick after the last but one. */
  pose(n: number, part: number): Pose { const p = this.ahead.pose(n, part); p.y = Math.max(0, p.y); return p; }
  settle(seconds: number) { this.ahead.settle(seconds); }
}
