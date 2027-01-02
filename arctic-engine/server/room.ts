import { randomBytes, randomInt } from 'node:crypto';
import { cleanName, MARKS, PINGS, REFUSED, TAKEN_OVER, type FromClient, type FromServer, type Phase, type Ping, type Player } from '../net/protocol.ts';
import { encode, IDLE, isKey } from '../sim/walker.ts';

/** What a game does at a start, besides its seeds: who has which place (below zero a bot, -1 for the first name of `bots`), and the course. */
export interface Setup { readonly slots: readonly number[]; readonly course: string }
/** What a room needs of a connection. */
export interface Line { send(text: string, optional?: boolean): void; close(code?: number): void; readonly heard: number }
/** One game being played. The room knows nothing about its rules. */
export interface Match {
  readonly tick: number; readonly over: boolean; /** The keys that every bear used in the last tick. */ readonly used: readonly number[]; /** Whether the computer plays this bear for a player who does nothing. */ minded?(slot: number): boolean; /** Goes up when `shapes` changed. */ readonly rev: number;
  /** One tick; the keys of computer bears are not used. */ step(keys: readonly number[]): void;
  shapes(): unknown; state(): unknown; /** Asked once, at the end. `players` are those at each place, null for who has left. */ result(players: readonly (Player | null)[]): unknown;
  /** Someone does not come back. */ leave(slot: number): void;
  where(slot: number): { x: number; z: number };
  /** What computer bears call out in the last tick. */ calls?(): readonly { slot: number; what: Ping }[];
  /** Whether this one is out for good. A game that says so lets the host skip the rest once no player is left in it. */ isOut?(slot: number): boolean;
}
export interface Mode { /** Most players, bots included, and least. */ max: number; min: number; bots: readonly string[]; /** How many bots a new room has. */ usual: number; /** `seed` makes the ice that everyone sees, `secret` what will happen to it. */ start(seed: number, bots: readonly boolean[], secret: number, setup: Setup): Match;
  /** The keys of a tick, when they are not those of a walker: at rest, whether a value is one, and the bits that ask for something once. */ keys?: { idle: number; is(v: unknown): v is number; once: number };
  /**
   * Ids of courses to choose from; the host chooses. A browser says which it has loaded: whoever has the chosen one is ready, and
   * a game starts with those. The results are shown in the lobby, so the next game starts from there.
   */ readonly courses?: readonly string[];
  /** Ids of what the host can choose to play, when nobody has to load anything for it: everyone still says when they are ready. The choice comes to `start` as the course. */ readonly choices?: readonly string[];
  /** This many marks are given out for as long as someone stays. Otherwise a mark is the place in the game. */ marks?: number;
  /** Draws lots for the places. */ shuffle?: boolean;
  /** Most people who only watch. */ watchers?: number;
  wait?: Waits;
  /** A token that comes while its player was heard less than this many milliseconds ago is a copied tab: another player. */ copies?: number;
  /** A game that has messages of its own. */ wire?: Wire }
/** Milliseconds: `grace` for someone who lost the connection, `silent` until a connection counts as lost, `beat` between two pings, `empty` for a room without people. */
export interface Waits { grace?: number; silent?: number; beat?: number; empty?: number }
/** Between the messages of a game and those of the room. Null is said to nobody. `local`: the browser runs on the computer of the server. */
export interface Wire { readonly version: number; read(message: Record<string, unknown>): FromClient | null; write(message: FromServer, local: boolean): object | null }
/** A message as text for the line, or null when the game has no such message. */
export const spoken = (mode: Mode, message: FromServer, local: boolean): string | null => { const m = mode.wire ? mode.wire.write(message, local) : message; return m && JSON.stringify(m); }

interface Member { id: number; token: string; /** The one before, until the browser shows that it has the new one. */ old: string; /** Counts the times that its keys are numbered anew. */ era: number; name: string; mark: number; ready: boolean; /** The courses that are loaded. */ loaded: Set<string>; local: boolean; line: Line | null; lost: number; queue: { seq: number; key: number }[]; /** Fewest keys that waited lately, and for how many ticks that was watched. */ least: number; watched: number; got: number; ack: number; key: number; silent: number; pinged: number }

/** A bear stands still this many milliseconds for someone who lost the connection. Then it is out of the game. */
export const GRACE = 20_000;
export const WATCHERS = 8;
/** Ticks played in one when the rest is skipped. */
const HURRY = 40;
const MAX_QUEUE = 16, KEEP = 3, SHOW = 3, PING_PAUSE = 1500;
/** What a key asks for once, so it may not be lost when keys are passed over. */
const ONCE = encode({ jump: true, act: true });

/** The people around one game. The server alone decides what happens; browsers only send keys. */
export class Room {
  readonly code: string; phase: Phase = 'lobby'; match: Match | null = null; empty = Date.now();
  private readonly mode: Mode; private readonly members: Member[] = []; private slots: number[] = []; private bots: number; private next = 1; private sent = 0; private left = new Set<number>(); private hurry = false; private crewed: Player[] = []; private result: unknown = null; private readonly grace: number; private readonly idle: number;
  course: string;
  /** `grace`: how long, in milliseconds, a bear waits for someone who lost the connection. */
  constructor(code: string, mode: Mode, grace = mode.wait?.grace ?? GRACE) { this.code = code; this.mode = mode; this.grace = grace; this.bots = mode.usual; this.idle = mode.keys?.idle ?? IDLE; this.course = (mode.courses ?? mode.choices)?.[0] ?? ''; }

  /** Lets someone in, or back in. Null when there is no place. */
  join(line: Line, name: unknown, token: unknown, local = false): number | null {
    let m = typeof token === 'string' ? this.members.find((o) => o.token === token || (token && o.old === token)) : undefined;
    if (m?.line && Date.now() - m.line.heard < (this.mode.copies ?? 0)) m = undefined;
    if (m) { const old = m.line; m.line = line; old?.close(TAKEN_OVER); m.name = cleanName(name) || m.name; m.local = local; m.loaded.clear(); }
    else {
      if (this.members.length >= this.mode.max + (this.mode.watchers ?? WATCHERS)) return null;
      const id = this.next++; m = { id, token: '', old: '', era: 0, name: cleanName(name) || `Bear ${id}`, mark: this.freeMark(), ready: false, loaded: new Set(), local, line, lost: 0, queue: [], least: 0, watched: 0, got: 0, ack: 0, key: this.idle, silent: 0, pinged: 0 };
      this.members.push(m);
    }
    // A token works once: a copy of an old one opens nothing. Only when the answer got lost may it be used again.
    m.old = m.token; m.token = randomBytes(24).toString('base64url'); this.anew(m);
    this.say(m, { t: 'you', id: m.id, token: m.token, code: this.code }); this.tell();
    if (this.match) { this.say(m, { t: 'shapes', rev: this.match.rev, w: this.match.shapes() }); this.show(m, false); }
    return m.id;
  }
  /** The browser numbers its keys from the start again. Keys of the time before may still be on their way: they do not count. */
  private anew(m: Member) { m.era++; m.queue = []; m.got = m.ack = m.silent = m.watched = 0; m.least = Infinity; m.key = this.idle; }
  /** The first mark that nobody has. When all are taken, a bot shares its own. */
  private freeMark() {
    const all = [...Array(this.mode.marks ?? 0).keys()].filter((n) => this.members.every((o) => o.mark !== n)), bots = this.phase === 'active' && this.members.length + this.crewed.length < this.mode.max ? this.crewed : [];
    return all.find((n) => bots.every((b) => b.mark !== n)) ?? 0;
  }
  leave(id: number, line: Line, now = Date.now()) {
    const m = this.members.find((o) => o.id === id); if (!m || m.line !== line) return;
    m.line = null; m.lost = Math.min(now, line.heard); m.key = this.idle; m.queue = []; m.ready = false;
    if (this.abandoned) this.empty = now; this.tell();
  }
  hear(id: number, line: Line, message: FromClient, now = Date.now()) {
    const m = this.members.find((o) => o.id === id); if (!m || m.line !== line) return; m.old = '';
    const host = m === this.host(), idle = this.phase !== 'active';
    if (message.t === 'keys') {
      if (message.era !== m.era || !Array.isArray(message.keys) || message.keys.length > 60 || !message.keys.every(this.mode.keys?.is ?? isKey) || !Number.isSafeInteger(message.seq) || message.seq < message.keys.length) return;
      const first = message.seq - message.keys.length + 1; if (first > m.got + 600) return;
      message.keys.forEach((key, n) => { if (first + n > m.got) { m.got = first + n; m.queue.push({ seq: first + n, key }); } });
      // Someone who sends faster than time passes gains nothing: only the newest keys count.
      if (m.queue.length > MAX_QUEUE) this.skip(m, m.queue.length - KEEP);
    } else if (message.t === 'loaded') { if (this.mode.courses?.includes(message.course) && !m.loaded.has(message.course)) { m.loaded.add(message.course); this.tell(); } }
    else if (message.t === 'course') { if (idle && host && message.course !== this.course && (this.mode.courses ?? this.mode.choices)?.includes(message.course)) { this.course = message.course; this.tell(); } }
    else if (message.t === 'ready' && idle && typeof message.on === 'boolean') { m.ready = message.on; this.tell(); }
    else if (message.t === 'bots' && idle && host && Number.isInteger(message.count) && message.count >= 0 && message.count < this.mode.max) { this.bots = message.count; this.tell(); }
    else if (message.t === 'remove' && idle && host && message.id !== id) this.remove(message.id);
    else if (message.t === 'start' && idle && host) this.start();
    else if (message.t === 'skip' && this.phase === 'active' && host && this.slots.every((o, n) => o < 0 || this.left.has(n) || this.match!.isOut?.(n))) this.hurry = true;
    else if (message.t === 'lobby' && this.phase === 'results' && host) { this.phase = 'lobby'; this.match = this.result = null; this.slots = []; for (const o of this.members) o.ready = false; this.tell(); }
    else if (message.t === 'ping' && this.phase === 'active' && PINGS.includes(message.what)) {
      const slot = this.slots.indexOf(id); if (slot < 0 || this.left.has(slot) || now - m.pinged < PING_PAUSE) return;
      m.pinged = now; this.call(slot, message.what);
    }
  }

  /** Everyone sees what the bear at this place calls, and where it is. */
  private call(slot: number, what: Ping) { const { x, z } = this.match!.where(slot); for (const o of this.members) this.say(o, { t: 'ping', from: this.slots[slot]!, what, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }); }

  /** Passes over the oldest keys. A jump among them still happens. */
  private skip(m: Member, count: number) { const gone = m.queue.splice(0, count), first = m.queue[0]; if (first) for (const { key } of gone) first.key |= key & (this.mode.keys?.once ?? ONCE); }

  private start() {
    const { courses, marks, shuffle } = this.mode, online = this.members.filter((m) => m.line && (!courses || this.isReady(m))), people = online.slice(0, this.mode.max);
    // Who only watches is not waited for.
    if (courses ? !people.length : !people.every((m) => m.ready || m === this.host())) return;
    const bots = this.crew(people); if (people.length + bots.length < this.mode.min) return;
    this.slots = [...people.map((m) => m.id), ...bots.map((b) => b.id)]; this.left.clear(); this.hurry = false; this.crewed = bots; this.result = null;
    if (shuffle) for (let n = this.slots.length - 1; n > 0; n--) { const k = randomInt(n + 1); [this.slots[n], this.slots[k]] = [this.slots[k]!, this.slots[n]!]; }
    if (!marks) people.forEach((m, n) => { m.mark = n; }); for (const m of this.members) this.anew(m);
    this.match = this.mode.start(randomInt(1, 2 ** 31), this.slots.map((id) => id < 0), randomInt(1, 2 ** 31), { slots: this.slots, course: this.course }); this.phase = 'active'; this.sent = this.match.rev;
    this.tell(); for (const m of this.members) { this.say(m, { t: 'shapes', rev: this.match.rev, w: this.match.shapes() }); this.show(m, false); }
  }
  /** Bots for the places that these people leave, with marks nobody of them has. */
  private crew(people: readonly Member[]): Player[] {
    const taken = Math.min(this.mode.max, people.length), free = [...Array(this.mode.marks ?? 0).keys()].filter((n) => people.every((m) => m.mark !== n)).reverse();
    return this.mode.bots.slice(0, Math.max(0, Math.min(this.bots, this.mode.max - taken))).map((name, n) => ({ id: -1 - n, name, mark: free[n] ?? taken + n, ready: true, online: true, bot: true, watching: false }));
  }

  tick() {
    const match = this.match; if (!match || this.phase !== 'active') return;
    const step = () => match.step(this.slots.map((id) => {
      const m = id > 0 ? this.members.find((o) => o.id === id) : undefined; if (!m) return this.idle;
      const next = m.queue.shift(); if (next) { m.key = next.key; m.ack = next.seq; m.silent = 0; } else if (++m.silent > 30) m.key = this.idle;
      // Keys that always wait are delay for nothing, left by a moment without connection: they go bit by bit.
      m.least = Math.min(m.least, m.queue.length); if (++m.watched >= 30) { if (m.least > 1) this.skip(m, Math.ceil((m.least - 1) / 2)); m.least = Infinity; m.watched = 0; }
      return m.key;
    }));
    step(); if (this.hurry) for (let n = 1; n < HURRY && !match.over; n++) step();
    for (const { slot, what } of match.calls?.() ?? []) this.call(slot, what);
    if (match.rev !== this.sent) { this.sent = match.rev; const w = match.shapes(); for (const m of this.members) this.say(m, { t: 'shapes', rev: match.rev, w }); }
    if (match.over) { for (const m of this.members) { this.show(m, false); m.ready = false; } const all = this.players(true); this.result = match.result(this.slots.map((id) => all.find((p) => p.id === id) ?? null)); this.phase = 'results'; this.tell(); }
    else if (!this.hurry && match.tick % SHOW === 0) for (const m of this.members) this.show(m, true);
  }
  /** Removes people who stayed away. Their bears leave the game, whatever was waiting for them. */
  tidy(now = Date.now()) {
    const gone = this.members.filter((m) => !m.line && now - m.lost > (this.phase === 'active' && this.slots.includes(m.id) ? this.grace : Math.min(5000, this.grace))); if (!gone.length) return;
    for (const m of gone) { this.members.splice(this.members.indexOf(m), 1); const slot = this.slots.indexOf(m.id); if (slot >= 0 && this.phase === 'active') { this.left.add(slot); this.match!.leave(slot); } }
    this.tell();
  }
  private remove(id: number) { const m = this.members.find((o) => o.id === id); if (!m) return; this.members.splice(this.members.indexOf(m), 1); this.say(m, { t: 'refused', reason: 'removed' }); m.line?.close(REFUSED); this.tell(); }
  has(line: unknown) { return this.members.some((m) => m.line === line); }
  get abandoned() { return !this.members.some((m) => m.line); }

  private host() { return this.members.find((m) => m.line); }
  private isReady(m: Member) { return this.mode.courses ? m.loaded.has(this.course) : m.ready; }
  private say(m: Member, message: FromServer, optional = false) { if (!m.line) return; const text = spoken(this.mode, message, m.local); if (text) m.line.send(text, optional); }
  /** Everyone in the room, and the bots of the game or of the next one. */
  private players(active: boolean): Player[] {
    const { marks, max } = this.mode;
    return [...this.members.map((m, n) => ({ id: m.id, name: m.name, mark: marks || (active && this.slots.includes(m.id)) ? m.mark : n % MARKS.length, ready: this.isReady(m), online: !!m.line, bot: false, watching: active ? !this.slots.includes(m.id) : n >= max })), ...(active ? this.crewed : this.crew(this.members))];
  }
  private tell() {
    const players = this.players(this.mode.courses ? this.phase === 'active' : this.phase !== 'lobby');
    for (const m of this.members) this.say(m, { t: 'room', era: m.era, phase: this.phase, host: this.host()?.id ?? 0, bots: this.bots, ...((this.mode.courses ?? this.mode.choices) && { course: this.course }), players, slots: this.slots, result: this.result });
  }
  private show(m: Member, optional: boolean) {
    const match = this.match!; this.say(m, { t: 'state', tick: match.tick, ack: m.ack, rev: match.rev, keys: [...match.used], minded: match.minded?.(this.slots.indexOf(m.id)) ?? false, w: match.state() }, optional);
  }
}
