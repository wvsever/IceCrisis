import { randomBytes, randomInt } from 'node:crypto';
import { cleanName, COLORS, TAKEN_OVER, type FromClient, type FromServer, type Phase, type Result } from '../src/net/protocol.ts';
import { IDLE, isControl, MAX_PLAYERS, MIN_PLAYERS, newRace, pack, ranking, RATE, step, type Race } from '../src/sim/race.ts';

/** What a room needs of a connection. */
export interface Line { send(text: string, optional?: boolean): void; close(code?: number): void; readonly heard: number }

interface Member {
  id: number; token: string; name: string; color: number; ready: boolean; line: Line | null; /** When the connection was lost. */ lost: number;
  /** Keys that arrived and are not used yet. */ queue: { seq: number; key: number }[]; got: number; ack: number; key: number; /** Ticks without news. */ silent: number;
}

/** A boat waits this many milliseconds for someone who lost the connection or reloads the page. */
export const AWAY = 2000;
const LAST_CALL = 45 * RATE, LONGEST = 8 * 60 * RATE, MAX_QUEUE = 9;

/** One race and the people in it. The server alone decides where the boats are; browsers only send keys. */
export class Room {
  readonly code: string;
  phase: Phase = 'lobby';
  race: Race | null = null;
  /** When the last one left. */
  empty = Date.now();
  private readonly members: Member[] = [];
  private grid: number[] = [];
  private results: Result[] = [];
  private next = 1;
  private firstFinish = 0;
  constructor(code: string) { this.code = code; }

  /** Lets someone in, or back in. Returns null when the room is full. */
  join(line: Line, name: unknown, token: unknown, addresses: string[], now = Date.now()): number | null {
    let m = typeof token === 'string' ? this.members.find((o) => o.token === token) : undefined;
    // A copied tab has the same token while the first one is still alive (it answers four times a second): that is another player.
    if (m?.line && now - m.line.heard < 700) m = undefined;
    if (m) {
      const old = m.line; m.line = line; old?.close(TAKEN_OVER);
      m.name = cleanName(name) || m.name; m.ready = false;
    } else {
      if (this.members.length >= MAX_PLAYERS) return null;
      const color = COLORS.findIndex((_, n) => this.members.every((o) => o.color !== n)), id = this.next++;
      m = { id, token: randomBytes(16).toString('hex'), name: cleanName(name) || `Bear ${id}`, color, ready: false, line, lost: 0, queue: [], got: 0, ack: 0, key: IDLE, silent: 0 };
      this.members.push(m);
    }
    // The browser starts counting its keys again.
    m.queue = []; m.got = m.ack = 0; m.key = IDLE; m.silent = 0;
    this.say(m, { t: 'you', id: m.id, token: m.token, race: this.code, addresses });
    this.tell();
    return m.id;
  }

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
    if (message.t === 'ready' && !m.ready) { m.ready = true; this.tell(); }
    else if (message.t === 'start' && this.phase !== 'race' && m === this.host()) this.start();
    else if (message.t === 'keys' && Array.isArray(message.keys) && message.keys.length <= 60 && message.keys.every(isControl) && Number.isSafeInteger(message.seq)) {
      const first = message.seq - message.keys.length + 1;
      message.keys.forEach((key, n) => { if (first + n > m.got) { m.got = first + n; m.queue.push({ seq: first + n, key }); } });
      // Someone who sends faster than time passes gains nothing: only the newest keys count.
      if (m.queue.length > MAX_QUEUE) m.queue.splice(0, m.queue.length - 3);
    }
  }

  private start() {
    const racers = this.members.filter((m) => m.line && m.ready);
    if (racers.length < MIN_PLAYERS) return;
    for (let n = racers.length - 1; n > 0; n--) { const k = randomInt(n + 1); [racers[n], racers[k]] = [racers[k]!, racers[n]!]; }
    this.grid = racers.map((m) => m.id);
    this.race = newRace(racers.length, randomInt(1, 2 ** 31));
    this.results = []; this.firstFinish = 0; this.phase = 'race';
    this.tell(); this.show();
  }

  /** Moves the race one tick on. */
  tick() {
    const race = this.race;
    if (!race || this.phase !== 'race') return;
    const racers = this.grid.map((id) => this.members.find((m) => m.id === id));
    step(race, racers.map((m) => {
      if (!m) return IDLE;
      const next = m.queue.shift();
      if (next) { m.key = next.key; m.ack = next.seq; m.silent = 0; }
      else if (++m.silent > RATE / 2) m.key = IDLE;
      return m.key;
    }));
    const done = race.boats.filter((b) => b.finish);
    if (done.length && !this.firstFinish) this.firstFinish = race.tick;
    const waiting = race.boats.some((b, n) => !b.finish && racers[n]);
    // A moment to see the last one cross the line.
    if ((!waiting && race.tick > Math.max(0, ...done.map((b) => b.finish)) + RATE) || (this.firstFinish && race.tick > this.firstFinish + LAST_CALL) || race.tick > LONGEST) this.finish(race);
    else if (race.tick % 3 === 0) this.show();
  }

  private finish(race: Race) {
    this.show();
    this.results = ranking(race.boats).map((n) => {
      const m = this.members.find((o) => o.id === this.grid[n]), b = race.boats[n]!;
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

  private host() { return this.members.find((m) => m.line); }
  private say(m: Member, message: FromServer, optional = false) { m.line?.send(JSON.stringify(message), optional); }
  private tell() {
    const players = this.members.map(({ id, name, color, ready, line }) => ({ id, name, color, ready, online: !!line }));
    for (const m of this.members) this.say(m, { t: 'room', phase: this.phase, host: this.host()?.id ?? 0, players, results: this.results, grid: this.grid });
  }
  private show() {
    const race = this.race!, boats = race.boats.map(pack), keys = this.grid.map((id) => this.members.find((m) => m.id === id)?.key ?? IDLE);
    for (const m of this.members) this.say(m, { t: 'state', tick: race.tick, ack: m.ack, boats, fish: race.fish, seed: race.seed, great: race.great, keys }, true);
  }
}
