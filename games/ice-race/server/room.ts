import { randomBytes, randomInt } from 'node:crypto';
import { cleanName, COLORS, TAKEN_OVER, type FromClient, type FromServer, type Phase, type Player, type Result } from '../src/net/protocol.ts';
import { autopilot } from '../src/sim/autopilot.ts';
import { COURSES, courseOf } from '../src/sim/courses.ts';
import { decode, encode, IDLE, isControl, LAST_CALL, MAX_PLAYERS, newRace, pack, ranking, RATE, step, type Race } from '../src/sim/race.ts';

/** What a room needs of a connection. */
export interface Line { send(text: string, optional?: boolean): void; close(code?: number): void; readonly heard: number }

interface Member {
  id: number; token: string; name: string; color: number; /** The courses that are loaded. */ loaded: Set<string>; line: Line | null; /** When the connection was lost. */ lost: number;
  /** Keys that arrived and are not used yet. */ queue: { seq: number; key: number }[]; /** Counts the times that its keys are numbered anew. */ era: number; got: number; ack: number; key: number; /** Ticks without news. */ silent: number;
}

/** A boat waits this many milliseconds for someone who lost the connection or reloads the page. */
export const AWAY = 2000;
const LONGEST = 8 * 60 * RATE, MAX_QUEUE = 9;

/** The computer bears, best first: name, line through the channel in metres to the right, whether it drifts, and for how many ticks of every 60 it lets go of the gas. */
const COMPUTERS = [['Siku', 2, true, 3], ['Aput', -4, true, 11], ['Miki', 5, false, 0], ['Ulva', -1, true, 18], ['Kallik', -6, false, 5], ['Tulok', 3.5, true, 24], ['Pim', 0, false, 14]] as const;

/** One race and the people in it. The server alone decides where the boats are; browsers only send keys. */
export class Room {
  readonly code: string;
  phase: Phase = 'lobby';
  race: Race | null = null;
  course = COURSES[0]!;
  /** When the last one left. */
  empty = Date.now();
  private readonly members: Member[] = [];
  private grid: number[] = [];
  private results: Result[] = [];
  private next = 1;
  private firstFinish = 0;
  private wanted = 3;
  /** The computer bears in the race; their numbers are below zero. */
  private crew: Player[] = [];
  private readonly crewKeys = new Map<number, number>();
  constructor(code: string) { this.code = code; }

  /** Lets someone in, or back in. Returns null when the room is full. */
  join(line: Line, name: unknown, token: unknown, addresses: string[], now = Date.now()): number | null {
    let m = typeof token === 'string' ? this.members.find((o) => o.token === token) : undefined;
    // A copied tab has the same token while the first one is still alive (it answers four times a second): that is another player.
    if (m?.line && now - m.line.heard < 700) m = undefined;
    if (m) {
      const old = m.line; m.line = line; old?.close(TAKEN_OVER);
      m.name = cleanName(name) || m.name; m.loaded.clear();
    } else {
      if (this.members.length >= MAX_PLAYERS) return null;
      const color = COLORS.findIndex((_, n) => this.members.every((o) => o.color !== n) && (this.phase !== 'race' || this.members.length + this.crew.length >= MAX_PLAYERS || this.crew.every((o) => o.color !== n))), id = this.next++;
      m = { id, token: randomBytes(16).toString('hex'), name: cleanName(name) || `Bear ${id}`, color, loaded: new Set(), line, lost: 0, queue: [], era: 0, got: 0, ack: 0, key: IDLE, silent: 0 };
      this.members.push(m);
    }
    this.anew(m);
    this.say(m, { t: 'you', id: m.id, token: m.token, race: this.code, addresses });
    this.tell();
    return m.id;
  }

  /** The browser numbers its keys from the start again. Keys of the time before may still be on their way: they do not count. */
  private anew(m: Member) { m.era++; m.queue = []; m.got = m.ack = m.silent = 0; m.key = IDLE; }

  leave(id: number, line: Line, now = Date.now()) {
    const m = this.members.find((o) => o.id === id);
    if (!m || m.line !== line) return;
    // A connection that went silent was lost when it was last heard, not when that was noticed.
    m.line = null; m.lost = Math.min(now, line.heard); m.key = IDLE; m.queue = [];
    if (!this.members.some((o) => o.line)) this.empty = now;
    this.tell();
  }

  hear(id: number, message: FromClient) {
    const m = this.members.find((o) => o.id === id);
    if (!m) return;
    if (message.t === 'ready') { const c = courseOf(message.course); if (c && !m.loaded.has(c.id)) { m.loaded.add(c.id); this.tell(); } }
    else if (message.t === 'course' && this.phase !== 'race' && m === this.host()) { const c = courseOf(message.course); if (c && c !== this.course) { this.course = c; this.tell(); } }
    else if (message.t === 'start' && this.phase !== 'race' && m === this.host()) this.start();
    else if (message.t === 'computers' && this.phase !== 'race' && m === this.host() && Number.isInteger(message.count) && message.count >= 0 && message.count < MAX_PLAYERS) { this.wanted = message.count; this.tell(); }
    else if (message.t === 'keys' && message.era === m.era && Array.isArray(message.keys) && message.keys.length <= 60 && message.keys.every(isControl) && Number.isSafeInteger(message.seq)) {
      const first = message.seq - message.keys.length + 1;
      message.keys.forEach((key, n) => { if (first + n > m.got) { m.got = first + n; m.queue.push({ seq: first + n, key }); } });
      // Someone who sends faster than time passes gains nothing: only the newest keys count.
      if (m.queue.length > MAX_QUEUE) m.queue.splice(0, m.queue.length - 3);
    }
  }

  private start() {
    const racers = this.members.filter((m) => m.line && this.isReady(m));
    if (!racers.length) return;
    this.crew = this.computers(racers); this.crewKeys.clear();
    this.grid = [...racers, ...this.crew].map((m) => m.id);
    for (let n = this.grid.length - 1; n > 0; n--) { const k = randomInt(n + 1); [this.grid[n], this.grid[k]] = [this.grid[k]!, this.grid[n]!]; }
    this.race = newRace(this.course, this.grid.length, randomInt(1, 2 ** 31));
    this.results = []; this.firstFinish = 0; this.phase = 'race';
    for (const m of this.members) this.anew(m);
    this.tell(); this.show();
  }

  /** Computer bears for the places that these people leave, in colours nobody has. */
  private computers(people: readonly Member[]): Player[] {
    const free = COLORS.map((_, n) => n).filter((n) => people.every((m) => m.color !== n)).reverse();
    return COMPUTERS.slice(0, Math.min(this.wanted, MAX_PLAYERS - people.length)).map(([name], n) => ({ id: -1 - n, name, color: free[n]!, ready: true, online: true, computer: true }));
  }
  private steer(race: Race, boat: number, id: number) {
    const [, line, drift, rest] = COMPUTERS[-1 - id]!, now = race.tick + id * 23;
    // It looks up a few times a second, like people do.
    if (now % 5 === 0 || !this.crewKeys.has(id)) { const { gas, wheel, space, boost } = decode(autopilot(race.course, race.boats[boat]!, line, drift, race.tick)); this.crewKeys.set(id, encode(((now % 60) + 60) % 60 < rest ? Math.min(0, gas) : gas, wheel, space, boost)); }
    return this.crewKeys.get(id)!;
  }

  /** Moves the race one tick on. */
  tick() {
    const race = this.race;
    if (!race || this.phase !== 'race') return;
    const racers = this.grid.map((id) => this.members.find((m) => m.id === id));
    step(race, racers.map((m, n) => {
      if (this.grid[n]! < 0) return this.steer(race, n, this.grid[n]!);
      if (!m) return IDLE;
      const next = m.queue.shift();
      if (next) { m.key = next.key; m.ack = next.seq; m.silent = 0; }
      else if (++m.silent > RATE / 2) m.key = IDLE;
      return m.key;
    }));
    const done = race.boats.filter((b) => b.finish);
    if (done.length && !this.firstFinish) this.firstFinish = race.tick;
    // Computer bears are only worth waiting for while someone sees them.
    const waiting = racers.some((m) => m) && race.boats.some((b, n) => !b.finish && (racers[n] || this.grid[n]! < 0));
    // A moment to see the last one cross the line.
    if ((!waiting && race.tick > Math.max(0, ...done.map((b) => b.finish)) + RATE) || (this.firstFinish && race.tick > this.firstFinish + LAST_CALL) || race.tick > LONGEST) this.finish(race);
    else if (race.tick % 3 === 0) this.show();
  }

  private finish(race: Race) {
    this.show();
    this.results = ranking(race.boats).map((n) => {
      const m = [...this.members, ...this.crew].find((o) => o.id === this.grid[n]), b = race.boats[n]!;
      return { id: this.grid[n]!, name: m?.name ?? 'Left the race', color: m?.color ?? 5, time: b.finish ? b.finish / RATE : null };
    });
    this.phase = 'results';
    this.tell();
  }

  /** Removes people who stayed away. */
  tidy(now = Date.now()) {
    const before = this.members.length;
    for (let n = this.members.length - 1; n >= 0; n--) if (!this.members[n]!.line && now - this.members[n]!.lost > AWAY) this.members.splice(n, 1);
    if (this.members.length !== before) this.tell();
  }
  get abandoned() { return !this.members.some((m) => m.line); }

  private isReady(m: Member) { return m.loaded.has(this.course.id); }
  private host() { return this.members.find((m) => m.line); }
  private say(m: Member, message: FromServer, optional = false) { m.line?.send(JSON.stringify(message), optional); }
  private tell() {
    const players: Player[] = this.members.map((m) => ({ id: m.id, name: m.name, color: m.color, ready: this.isReady(m), online: !!m.line }));
    players.push(...(this.phase === 'race' ? this.crew : this.computers(this.members)));
    for (const m of this.members) this.say(m, { t: 'room', era: m.era, phase: this.phase, host: this.host()?.id ?? 0, computers: this.wanted, course: this.course.id, players, results: this.results, grid: this.grid });
  }
  private show() {
    const race = this.race!, boats = race.boats.map(pack), keys = this.grid.map((id) => this.members.find((m) => m.id === id)?.key ?? this.crewKeys.get(id) ?? IDLE);
    for (const m of this.members) this.say(m, { t: 'state', tick: race.tick, ack: m.ack, boats, fish: race.fish, seed: race.seed, great: race.great, keys }, true);
  }
}
