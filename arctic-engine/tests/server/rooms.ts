import { createServer } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { PROTOCOL, REFUSED, TAKEN_OVER, type FromClient, type FromServer } from '../../net/protocol.ts';
import { Pilot, type Model } from '../../net/pilot.ts';
import { isAllowed, runRooms } from '../../server/host.ts';
import { GRACE, Room, type Line, type Mode } from '../../server/room.ts';
import { encode, type Walker } from '../../sim/walker.ts';

type Of<K extends FromServer['t']> = Extract<FromServer, { t: K }>;
/** Someone at the other end of a line. */
class Person implements Line {
  heard = Date.now(); readonly got: FromServer[] = []; closed = 0; id = 0; seq = 0; private readonly room: Room;
  constructor(room: Room) { this.room = room; }
  send(text: string) { this.got.push(JSON.parse(text) as FromServer); if (this.got.length > 4000) this.got.splice(0, 2000); } close(code = 1000) { this.closed = code; }
  join(name: string, token: string | null = null) { const id = this.room.join(this, name, token); if (id !== null) this.id = id; return id; }
  say(m: FromClient, now?: number) { this.room.hear(this.id, this, m, now); }
  last<K extends FromServer['t']>(t: K) { return this.got.filter((m): m is Of<K> => m.t === t).at(-1)!; }
  keys(...keys: number[]) { this.seq += keys.length; this.say({ t: 'keys', era: this.last('room').era, seq: this.seq, keys }); }
}
/** Runs a game until it is over, or for so many ticks. */
const play = (room: Room, ticks: number) => { for (let n = 0; n < ticks && room.phase === 'active'; n++) room.tick(); };
const start = (mode: Mode, people: number, bots: number) => {
  const room = new Room('ABCDE', mode), all = Array.from({ length: people }, (_, n) => { const p = new Person(room); p.join(`P${n}`); return p; });
  all[0]!.say({ t: 'bots', count: bots }); for (const p of all) p.say({ t: 'ready', on: true }); all[0]!.say({ t: 'start' }); return { room, all };
};

/** What every game on foot has to hold with its rules in the shared room. */
export const rooms = (mode: Mode) => describe('rooms', () => {
  it.each([[1, mode.max - 1], [2, 0], [mode.max, 0]])('starts with %i players and %i bots, and everyone gets the same game', (people, bots) => {
    const { room, all } = start(mode, people, bots); expect(room.phase).toBe('active'); play(room, 300);
    const first = all[0]!.last('state'); expect(all[0]!.last('room').slots).toHaveLength(people + bots); expect((first.w as { bears: unknown[] }).bears).toHaveLength(people + bots);
    for (const p of all) expect(p.last('state').w).toEqual(first.w);
  });
  it('waits for everyone to be ready, and only the host decides', () => {
    const room = new Room('ABCDE', mode), a = new Person(room), b = new Person(room); a.join('A'); b.join('B');
    b.say({ t: 'start' }); expect(room.phase).toBe('lobby'); a.say({ t: 'start' }); expect(room.phase).toBe('lobby');
    b.say({ t: 'bots', count: 0 }); expect(a.last('room').bots).toBe(mode.usual);
    b.say({ t: 'ready', on: true }); a.say({ t: 'start' }); expect(room.phase).toBe('active');
  });
  it('needs a second bear', () => { const { room } = start(mode, 1, 0); expect(room.phase).toBe('lobby'); });
  it('gives a bear back for its token, once, and shuts the old line', () => {
    const { room, all: [a, b] } = start(mode, 2, 0); play(room, 400); const token = b!.last('you').token, again = new Person(room);
    expect(again.join('B', token)).toBe(b!.id); expect(b!.closed).toBe(TAKEN_OVER); expect(again.last('shapes').rev).toBe(again.last('state').rev);
    b!.say({ t: 'keys', era: 2, seq: 999, keys: [encode({ jump: true })] }); play(room, 3); expect(again.last('state').ack).toBe(0);
    again.keys(0); const thief = new Person(room); expect(thief.join('B', token)).not.toBe(b!.id); expect(thief.last('room').players.find((p) => p.id === thief.id)!.watching).toBe(true);
    // Nobody else ever sees a token.
    expect(JSON.stringify(a!.got.filter((m) => m.t !== 'you'))).not.toContain(again.last('you').token);
  });
  it('lets a bear go that stays away too long, and not sooner', () => {
    const { room, all: [a, b] } = start(mode, 2, 1); play(room, 400); const now = Date.now(); b!.heard = now; room.leave(b!.id, b!, now);
    room.tidy(now + GRACE - 1000); expect(a!.last('room').players.find((p) => p.id === b!.id)?.online).toBe(false);
    room.tidy(now + GRACE + 1000); expect(a!.last('room').players.some((p) => p.id === b!.id)).toBe(false); play(room, 60);
  });
  it('waits 20 seconds, or as long as the server was told', () => {
    expect(GRACE).toBe(20_000); const room = new Room('ABCDE', { ...mode, usual: 0 }, 90_000), a = new Person(room), b = new Person(room), online = () => a.last('room').players.map((p) => p.online);
    a.join('A'); b.join('B'); b.say({ t: 'ready', on: true }); a.say({ t: 'start' }); expect(room.phase).toBe('active'); const now = Date.now(); room.leave(b.id, b, now);
    room.tidy(now + 89_000); expect(online()).toEqual([true, false]); room.tidy(now + 91_000); expect(online()).toEqual([true]);
  });
  it('does not believe impossible keys', () => {
    const { room, all: [a] } = start(mode, 1, 1); play(room, 300); const { era } = a!.last('room'), bad = (m: object) => a!.say({ era, ...m } as FromClient);
    for (const keys of [['x'], [-1], [1.5], [1e9], 'no', Array(61).fill(0), [null]]) bad({ t: 'keys', seq: 10, keys }); bad({ t: 'keys', seq: 1e15, keys: [0] }); bad({ t: 'keys', seq: 'a', keys: [0] }); bad({ t: 'nonsense' }); bad({ t: 'ping', what: '<b>' });
    play(room, 3); expect(a!.last('state').ack).toBe(0);
    a!.keys(...Array<number>(60).fill(encode({ jump: true }))); a!.say({ t: 'keys', era, seq: 5, keys: [0, 0, 0] }); play(room, 3); expect(a!.last('state').ack).toBeGreaterThan(55); expect(a!.last('state').ack).toBeLessThanOrEqual(60);
  });
  it('passes on what a computer bear calls, from where it is', () => { const { room, all: [a] } = start(mode, 1, 1); play(room, 300); let once = true; room.match!.calls = () => (once ? ((once = false), [{ slot: 1, what: 'safe' as const }]) : []); play(room, 3); const { slots } = a!.last('room'); expect(a!.got.filter((m) => m.t === 'ping')).toEqual([expect.objectContaining({ from: slots[1], what: 'safe' })]); });
  it('lets a flood of pings through one at a time', () => { const { room, all: [a] } = start(mode, 1, 1); play(room, 300); const t = Date.now(); for (let n = 0; n < 50; n++) a!.say({ t: 'ping', what: 'help' }, t + n); expect(a!.got.filter((m) => m.t === 'ping')).toHaveLength(1); });
  it('keeps the seed and what is to come to itself while it is played', () => {
    const { room, all: [a] } = start(mode, 1, 2); play(room, 900); const text = JSON.stringify(a!.got); for (const word of ['seed', 'breaks', 'random']) expect(text).not.toContain(`"${word}"`);
  });
  it('plays to a result, and again', () => {
    const { room, all: [a] } = start(mode, 1, mode.max - 1); play(room, 60 * 60 * 16); expect(room.phase).toBe('results'); expect(a!.last('room').result).toBeTruthy();
    a!.say({ t: 'lobby' }); expect(room.phase).toBe('lobby'); a!.say({ t: 'start' }); expect(room.phase).toBe('active'); play(room, 400); expect(a!.last('state').tick).toBeGreaterThan(0);
  }, 60_000);
  /** Someone with the browser's own code, who runs one way; returns how far the bear got, and what is said on a line that takes `late` ticks. */
  const drive = (room: Room, p: Person, ticks: number, key: number, late = 0, pilot = new Pilot({ unpack: (tick: number) => ({ tick }), advance: (w: { tick: number }) => { w.tick++; }, walkers: () => [] } as unknown as Model<{ tick: number }, unknown, unknown>, 0)) => {
    const { era } = p.last('room'), post: { at: number; m: FromClient }[] = []; let seen = p.got.length; pilot.shape(room.match!.rev, null);
    for (let n = 0; n < ticks; n++) {
      room.tick(); for (; seen < p.got.length; seen++) { const m = p.got[seen]!; if (m.t === 'state') pilot.hear(m as never); else if (m.t === 'shapes') pilot.shape(m.rev, null); }
      pilot.tick(key); const out = pilot.post(); if (out) post.push({ at: n + late, m: { t: 'keys', era, ...out } }); while (post.length && post[0]!.at <= n) p.say(post.shift()!.m);
    }
    return pilot;
  };
  const north = encode({ heading: 0 });
  it('listens in the second round as in the first', () => {
    const { room, all: [a] } = start(mode, 1, mode.max - 1), way = () => { while (room.match!.tick < 1) room.tick(); a!.got.length && drive(room, a!, 40, north); return a!.last('state').ack; };
    expect(way()).toBeGreaterThan(30); play(room, 60 * 60 * 16); a!.say({ t: 'lobby' }); a!.say({ t: 'start' }); expect(room.phase).toBe('active'); expect(way()).toBeGreaterThan(30); expect(a!.last('state').keys[0]).toBe(north);
  }, 60_000);
  it('listens at once after a lost connection, whatever was still on its way', () => {
    const { room, all: [a] } = start(mode, 1, 1); play(room, 300); drive(room, a!, 200, north); const { era } = a!.last('room'), { token } = a!.last('you'), back = new Person(room); room.leave(a!.id, a!); expect(back.join('A', token)).toBe(a!.id);
    // What the browser sent before it heard that it is back.
    back.say({ t: 'keys', era, seq: 203, keys: [0, 0, 0] }); drive(room, back, 30, north); expect(back.last('state').ack).toBeGreaterThan(20); expect(back.last('state').ack).toBeLessThan(31);
  });
  it('gives a bear back when the answer to the first try got lost', () => {
    const { room, all: [, b] } = start(mode, 2, 0); play(room, 300); const { token } = b!.last('you'), lost = new Person(room), again = new Person(room);
    expect(lost.join('B', token)).toBe(b!.id); expect(again.join('B', token)).toBe(b!.id);
  });
  it('gets rid of keys that wait, and forgets no jump', () => {
    const { room, all: [a] } = start(mode, 1, 1); play(room, 300); a!.keys(...Array<number>(12).fill(north)); for (let n = 0; n < 400; n++) { room.tick(); a!.keys(north); } expect(a!.seq - a!.last('state').ack).toBeLessThan(6);
    a!.keys(encode({ heading: 0, jump: true }), ...Array<number>(30).fill(north)); let jumped = false; for (let n = 0; n < 6; n++) { room.tick(); jumped ||= !!(room.match!.used[0]! & encode({ jump: true })); } expect(jumped).toBe(true);
  });
  it('tells what computer bears do', () => { const { room, all: [a] } = start(mode, 1, 1); let moved = false; for (let n = 0; n < 1500 && room.phase === 'active'; n++) { room.tick(); moved ||= a!.last('state').keys[1] !== 0; } expect(moved).toBe(true); });
  it('does not wait for people who only watch, and lets the host take someone out', () => {
    const room = new Room('ABCDE', mode), all = Array.from({ length: mode.max + 1 }, (_, n) => { const p = new Person(room); p.join(`P${n}`); return p; }); for (const p of all.slice(1, mode.max)) p.say({ t: 'ready', on: true });
    all[1]!.say({ t: 'remove', id: all[2]!.id }); expect(all[1]!.last('room').players).toHaveLength(mode.max + 1 + 0);
    all[0]!.say({ t: 'start' }); expect(room.phase).toBe('active');
    const calm = new Room('ABCDE', mode), a = new Person(calm), b = new Person(calm); a.join('A'); b.join('B'); a.say({ t: 'remove', id: b.id }); expect(b.closed).toBe(REFUSED); expect(calm.has(b)).toBe(false); a.say({ t: 'start' }); expect(calm.phase).toBe('active');
  });
  it('stops a watcher\'s picture when nothing comes any more', () => { const p = new Pilot({ unpack: (tick: number) => ({ tick }), advance: (w: { tick: number }) => { w.tick++; }, walkers: () => [] as Walker[] }, -1); p.shape(1, null); p.hear({ t: 'state', tick: 0, ack: 0, rev: 1, keys: [], minded: false, w: null }); for (let n = 0; n < 500; n++) p.tick(0); expect(p.world!.tick).toBe(60); });
  it('lets late people watch, and turns away too many', () => {
    const { room } = start(mode, 1, 1); let n = 0; for (; n < 40; n++) if (new Person(room).join('W') === null) break; expect(n).toBe(mode.max + 8 - 1);
  });
});

/** The same over real sockets. */
export const sockets = (mode: Mode) => describe('server', () => {
  const stops: (() => void)[] = []; afterEach(() => { for (const s of stops.splice(0)) s(); });
  const open = async (own?: string[]) => { const http = createServer(), stop = runRooms(http, mode, true, own); await new Promise<void>((r) => http.listen(0, '127.0.0.1', r)); stops.push(() => { stop(); http.close(); http.closeAllConnections(); }); return `ws://127.0.0.1:${(http.address() as AddressInfo).port}/ws`; };
  const dial = async (url: string) => { const s = new WebSocket(url), got: FromServer[] = [], closed = new Promise<number>((r) => { s.onclose = (e) => r(e.code); }); s.onmessage = (e) => got.push(JSON.parse(e.data as string) as FromServer); await new Promise((r, no) => { s.onopen = r; s.onerror = no; }); return { s, got, closed, join: (v = PROTOCOL) => s.send(JSON.stringify({ t: 'join', v, code: null, name: ' <b>Bo</b> ', token: null })) }; };
  const until = async (f: () => unknown) => { for (let n = 0; n < 200; n++) { if (f()) return; await new Promise((r) => setTimeout(r, 20)); } throw new Error('Nothing came'); };
  it('plays in real time', async () => {
    const p = await dial(await open()); p.join(); await until(() => p.got.some((m) => m.t === 'room')); p.s.send(JSON.stringify({ t: 'start' })); await until(() => p.got.filter((m) => m.t === 'state').length > 8);
    const states = p.got.filter((m): m is Of<'state'> => m.t === 'state'); expect(states.at(-1)!.tick - states[1]!.tick).toBeGreaterThanOrEqual(15);
  });
  it('shuts out old versions, broken text and floods', async () => {
    const url = await open(), old = await dial(url); old.join(0); expect(await old.closed).toBe(REFUSED);
    const odd = await dial(url); odd.s.send('{'); expect(await odd.closed).toBe(1007);
    const flood = await dial(url); flood.join(); for (let n = 0; n < 400; n++) flood.s.send('{"t":"ready","on":true}'); expect(await flood.closed).toBe(1008);
    const big = await dial(url); big.s.send('x'.repeat(5000)); expect(await big.closed).toBe(1009);
  });
  /** Sends raw bytes and gives what comes back until the line is shut. */
  const raw = (url: string, path: string, then: (s: ReturnType<typeof connect>) => void = () => {}) => new Promise<string>((done) => { let text = '', told = false; const s = connect(Number(new URL(url).port), '127.0.0.1', () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`)); s.on('data', (d) => { text += d.toString('latin1'); if (!told) { told = true; then(s); } }); s.on('close', () => done(text)); s.on('error', () => {}); });
  it('survives odd addresses and lines that break off', async () => {
    const url = await open(); expect(await raw(url, '//')).toContain('400'); expect(await raw(url, '/other')).toContain('404');
    await Promise.all(Array.from({ length: 10 }, () => new Promise<void>((done) => { const s = connect(Number(new URL(url).port), '127.0.0.1', () => { s.write('GET /other HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\nx'); setTimeout(() => { s.resetAndDestroy(); done(); }, 20); }); s.on('error', () => {}); })));
    const p = await dial(url); p.join(); await until(() => p.got.some((m) => m.t === 'you'));
  });
  it('hangs up on floods of pings and on odd control frames', async () => {
    const url = await open(), ping = Buffer.from([0x89, 0x80, 0, 0, 0, 0]); expect(await raw(url, '/ws', (s) => s.write(Buffer.concat(Array<Buffer>(300).fill(ping))))).toContain('\x88\x02\x03\xf0');
    expect(await raw(url, '/ws', (s) => s.write(Buffer.from([0x09, 0x80, 0, 0, 0, 0])))).toContain('\x88\x02\x03\xea');
  });
  it('gives one address only so many rooms and lines, and forgets nobody else', async () => {
    const url = await open([]), all: Awaited<ReturnType<typeof dial>>[] = []; for (let n = 0; n < 11; n++) { const p = await dial(url); p.join(); all.push(p); } expect(await all[10]!.closed).toBe(REFUSED); await until(() => all.slice(0, 10).every((p) => p.got.some((m) => m.t === 'you')));
    let open_ = 10; try { for (; open_ < 60; open_++) await dial(url); } catch { /* Full. */ } expect(open_).toBeLessThanOrEqual(40);
  });
  it('opens only for its own page', () => {
    expect(isAllowed(undefined, 'a:1')).toBe(true); expect(isAllowed('http://a:1', 'a:1')).toBe(true); expect(isAllowed('http://evil', 'a:1')).toBe(false); expect(isAllowed('null', 'a:1')).toBe(false); expect(isAllowed('https://b', 'a:1', 'https://b')).toBe(true);
  });
});
