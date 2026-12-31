import { randomBytes, randomInt } from 'node:crypto';
import { cleanName, MARKS, PINGS, REFUSED, TAKEN_OVER, type FromClient, type FromServer, type Phase, type Player } from '../net/protocol.ts';
import { encode, IDLE, isKey } from '../sim/walker.ts';

/** What a room needs of a connection. */
export interface Line { send(text: string, optional?: boolean): void; close(code?: number): void; readonly heard: number }
/** One game being played. The room knows nothing about its rules. */
export interface Match {
  readonly tick: number; readonly over: boolean; /** The keys that every bear used in the last tick. */ readonly used: readonly number[]; /** Whether the computer plays this bear for a player who does nothing. */ minded?(slot: number): boolean; /** Goes up when `shapes` changed. */ readonly rev: number;
  /** One tick; the keys of computer bears are not used. */ step(keys: readonly number[]): void;
  shapes(): unknown; state(): unknown; result(): unknown;
  /** Someone does not come back. */ leave(slot: number): void;
  where(slot: number): { x: number; z: number };
}
export interface Mode { /** Most players, bots included, and least. */ max: number; min: number; bots: readonly string[]; /** How many bots a new room has. */ usual: number; /** The ice that everyone sees comes from `seed`; what will happen to it from `secret`. */ start(seed: number, bots: readonly boolean[], secret: number): Match }

interface Member { id: number; token: string; /** The one before, until the browser shows that it has the new one. */ old: string; /** Counts the times that its keys are numbered anew. */ era: number; name: string; mark: number; ready: boolean; line: Line | null; lost: number; queue: { seq: number; key: number }[]; /** Fewest keys that waited lately, and for how many ticks that was watched. */ least: number; watched: number; got: number; ack: number; key: number; silent: number; pinged: number }

/** A bear stands still this many milliseconds for someone who lost the connection. Then it is out of the game. */
export const GRACE = 20_000;
export const WATCHERS = 8;
const MAX_QUEUE = 16, KEEP = 3, SHOW = 3, PING_PAUSE = 1500;
/** What a key asks for once, so it may not be lost when keys are passed over. */
const ONCE = encode({ jump: true, act: true });

/** The people around one game. The server alone decides what happens; browsers only send keys. */
export class Room {
  readonly code: string; phase: Phase = 'lobby'; match: Match | null = null; empty = Date.now();
  private readonly mode: Mode; private readonly members: Member[] = []; private slots: number[] = []; private bots: number; private next = 1; private sent = 0; private left = new Set<number>(); private readonly grace: number;
  /** `grace`: how long, in milliseconds, a bear waits for someone who lost the connection. */
  constructor(code: string, mode: Mode, grace = GRACE) { this.code = code; this.mode = mode; this.grace = grace; this.bots = mode.usual; }

  /** Lets someone in, or back in. Null when there is no place. */
  join(line: Line, name: unknown, token: unknown): number | null {
    let m = typeof token === 'string' ? this.members.find((o) => o.token === token || (token && o.old === token)) : undefined;
    if (m) { const old = m.line; m.line = line; old?.close(TAKEN_OVER); m.name = cleanName(name) || m.name; }
    else {
      if (this.members.length >= this.mode.max + WATCHERS) return null;
      const id = this.next++; m = { id, token: '', old: '', era: 0, name: cleanName(name) || `Bear ${id}`, mark: 0, ready: false, line, lost: 0, queue: [], least: 0, watched: 0, got: 0, ack: 0, key: IDLE, silent: 0, pinged: 0 };
      this.members.push(m);
    }
    // A token works once: a copy of an old one opens nothing. Only when the answer got lost may it be used again.
    m.old = m.token; m.token = randomBytes(24).toString('base64url'); this.anew(m);
    this.say(m, { t: 'you', id: m.id, token: m.token, code: this.code }); this.tell();
    if (this.match) { this.say(m, { t: 'shapes', rev: this.match.rev, w: this.match.shapes() }); this.show(m, false); }
    return m.id;
  }
  /** The browser numbers its keys from the start again. Keys of the time before may still be on their way: they do not count. */
  private anew(m: Member) { m.era++; m.queue = []; m.got = m.ack = m.silent = m.watched = 0; m.least = Infinity; m.key = IDLE; }
  leave(id: number, line: Line, now = Date.now()) {
    const m = this.members.find((o) => o.id === id); if (!m || m.line !== line) return;
    m.line = null; m.lost = Math.min(now, line.heard); m.key = IDLE; m.queue = []; m.ready = false;
    if (this.abandoned) this.empty = now; this.tell();
  }
  hear(id: number, line: Line, message: FromClient, now = Date.now()) {
    const m = this.members.find((o) => o.id === id); if (!m || m.line !== line) return; m.old = '';
    const host = m === this.host(), idle = this.phase !== 'active';
    if (message.t === 'keys') {
      if (message.era !== m.era || !Array.isArray(message.keys) || message.keys.length > 60 || !message.keys.every(isKey) || !Number.isSafeInteger(message.seq) || message.seq < message.keys.length) return;
      const first = message.seq - message.keys.length + 1; if (first > m.got + 600) return;
      message.keys.forEach((key, n) => { if (first + n > m.got) { m.got = first + n; m.queue.push({ seq: first + n, key }); } });
      // Someone who sends faster than time passes gains nothing: only the newest keys count.
      if (m.queue.length > MAX_QUEUE) this.skip(m, m.queue.length - KEEP);
    } else if (message.t === 'ready' && idle && typeof message.on === 'boolean') { m.ready = message.on; this.tell(); }
    else if (message.t === 'bots' && idle && host && Number.isInteger(message.count) && message.count >= 0 && message.count < this.mode.max) { this.bots = message.count; this.tell(); }
    else if (message.t === 'remove' && idle && host && message.id !== id) this.remove(message.id);
    else if (message.t === 'start' && idle && host) this.start();
    else if (message.t === 'lobby' && this.phase === 'results' && host) { this.phase = 'lobby'; this.match = null; this.slots = []; for (const o of this.members) o.ready = false; this.tell(); }
    else if (message.t === 'ping' && this.phase === 'active' && PINGS.includes(message.what)) {
      const slot = this.slots.indexOf(id); if (slot < 0 || this.left.has(slot) || now - m.pinged < PING_PAUSE) return;
      m.pinged = now; const { x, z } = this.match!.where(slot); for (const o of this.members) this.say(o, { t: 'ping', from: id, what: message.what, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
    }
  }

  /** Passes over the oldest keys. A jump among them still happens. */
  private skip(m: Member, count: number) { const gone = m.queue.splice(0, count), first = m.queue[0]; if (first) for (const { key } of gone) first.key |= key & ONCE; }

  private start() {
    const online = this.members.filter((m) => m.line), people = online.slice(0, this.mode.max);
    // Who only watches is not waited for.
    if (!people.every((m) => m.ready || m === this.host())) return;
    const bots = this.crew(people.length); if (people.length + bots.length < this.mode.min) return;
    this.slots = [...people.map((m) => m.id), ...bots.map((b) => b.id)]; this.left.clear();
    people.forEach((m, n) => { m.mark = n; }); for (const m of this.members) this.anew(m);
    this.match = this.mode.start(randomInt(1, 2 ** 31), this.slots.map((id) => id < 0), randomInt(1, 2 ** 31)); this.phase = 'active'; this.sent = this.match.rev;
    this.tell(); for (const m of this.members) { this.say(m, { t: 'shapes', rev: this.match.rev, w: this.match.shapes() }); this.show(m, false); }
  }
  private crew(people: number): Player[] { return this.mode.bots.slice(0, Math.max(0, Math.min(this.bots, this.mode.max - people))).map((name, n) => ({ id: -1 - n, name, mark: people + n, ready: true, online: true, bot: true, watching: false })); }

  tick() {
    const match = this.match; if (!match || this.phase !== 'active') return;
    match.step(this.slots.map((id) => {
      const m = id > 0 ? this.members.find((o) => o.id === id) : undefined; if (!m) return IDLE;
      const next = m.queue.shift(); if (next) { m.key = next.key; m.ack = next.seq; m.silent = 0; } else if (++m.silent > 30) m.key = IDLE;
      // Keys that always wait are delay for nothing, left by a moment without connection: they go bit by bit.
      m.least = Math.min(m.least, m.queue.length); if (++m.watched >= 30) { if (m.least > 1) this.skip(m, Math.ceil((m.least - 1) / 2)); m.least = Infinity; m.watched = 0; }
      return m.key;
    }));
    if (match.rev !== this.sent) { this.sent = match.rev; const w = match.shapes(); for (const m of this.members) this.say(m, { t: 'shapes', rev: match.rev, w }); }
    if (match.over) { for (const m of this.members) { this.show(m, false); m.ready = false; } this.phase = 'results'; this.tell(); }
    else if (match.tick % SHOW === 0) for (const m of this.members) this.show(m, true);
  }
  /** Removes people who stayed away. Their bears leave the game, whatever was waiting for them. */
  tidy(now = Date.now()) {
    const gone = this.members.filter((m) => !m.line && now - m.lost > (this.phase === 'active' && this.slots.includes(m.id) ? this.grace : 5000)); if (!gone.length) return;
    for (const m of gone) { this.members.splice(this.members.indexOf(m), 1); const slot = this.slots.indexOf(m.id); if (slot >= 0 && this.phase === 'active') { this.left.add(slot); this.match!.leave(slot); } }
    this.tell();
  }
  private remove(id: number) { const m = this.members.find((o) => o.id === id); if (!m) return; this.members.splice(this.members.indexOf(m), 1); this.say(m, { t: 'refused', reason: 'removed' }); m.line?.close(REFUSED); this.tell(); }
  has(line: unknown) { return this.members.some((m) => m.line === line); }
  get abandoned() { return !this.members.some((m) => m.line); }

  private host() { return this.members.find((m) => m.line); }
  private say(m: Member, message: FromServer, optional = false) { m.line?.send(JSON.stringify(message), optional); }
  private tell() {
    const active = this.phase !== 'lobby', people: Player[] = this.members.map((m, n) => ({ id: m.id, name: m.name, mark: active && this.slots.includes(m.id) ? m.mark : n % MARKS.length, ready: m.ready, online: !!m.line, bot: false, watching: active ? !this.slots.includes(m.id) : n >= this.mode.max }));
    const crew = active ? this.slots.flatMap((id, n) => (id < 0 ? [{ id, name: this.mode.bots[-1 - id]!, mark: n, ready: true, online: true, bot: true, watching: false }] : [])) : this.crew(Math.min(this.mode.max, this.members.length));
    for (const m of this.members) this.say(m, { t: 'room', era: m.era, phase: this.phase, host: this.host()?.id ?? 0, bots: this.bots, players: [...people, ...crew], slots: this.slots, result: this.phase === 'results' ? this.match!.result() : null });
  }
  private show(m: Member, optional: boolean) {
    const match = this.match!; this.say(m, { t: 'state', tick: match.tick, ack: m.ack, rev: match.rev, keys: [...match.used], minded: match.minded?.(this.slots.indexOf(m.id)) ?? false, w: match.state() }, optional);
  }
}
