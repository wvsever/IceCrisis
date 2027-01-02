import { describe, expect, it } from 'vitest';
import type { FromClient, FromServer } from '../../net/protocol.ts';
import { Room, type Line, type Match, type Mode, type Setup } from '../../server/room.ts';

type Said<K extends FromServer['t']> = Extract<FromServer, { t: K }>;
class Person implements Line {
  heard = Date.now(); closed = 0; id = 0; readonly got: FromServer[] = []; private readonly room: Room;
  constructor(room: Room, name = 'A', token: string | null = null) { this.room = room; this.id = room.join(this, name, token) ?? 0; }
  send(text: string) { this.got.push(JSON.parse(text) as FromServer); } close(code = 1000) { this.closed = code; }
  say(m: FromClient) { this.room.hear(this.id, this, m); }
  last<K extends FromServer['t']>(t: K) { return this.got.filter((m): m is Said<K> => m.t === t).at(-1)!; }
  get mark() { return this.last('room').players.find((p) => p.id === this.id)!.mark; }
}
/** A game without rules that ends after ten ticks, with everything that a game may choose. */
function game(more: Partial<Mode> = {}) {
  const starts: Setup[] = [], mode: Mode = {
    max: 4, min: 1, usual: 2, bots: ['X', 'Y', 'Z'], courses: ['one', 'two'], marks: 4, watchers: 0, copies: 700, wait: { grace: 2000 }, keys: { idle: 4, is: (v): v is number => v === 4 || v === 5, once: 0 },
    start(_seed, bots, _secret, setup): Match { starts.push(setup); let tick = 0, used = bots.map(() => 4); return { get tick() { return tick; }, get over() { return tick >= 10; }, get used() { return used; }, rev: 0, step(keys) { tick++; used = [...keys]; }, shapes: () => null, state: () => tick, result: (players) => players.map((p) => p?.name ?? null), leave() {}, where: () => ({ x: 0, z: 0 }) }; }, ...more,
  };
  return { mode, starts, room: new Room('ABCDE', mode) };
}

describe('a room with courses', () => {
  it('starts with whoever has loaded the course that the host chose', () => {
    const { room, starts } = game(), a = new Person(room), b = new Person(room, 'B'); a.say({ t: 'start' }); expect(room.phase).toBe('lobby');
    b.say({ t: 'course', course: 'two' }); expect(room.course).toBe('one'); a.say({ t: 'course', course: 'nowhere' }); expect(room.course).toBe('one'); a.say({ t: 'course', course: 'two' }); expect(a.last('room').course).toBe('two');
    a.say({ t: 'loaded', course: 'one' }); expect(a.last('room').players[0]!.ready).toBe(false); b.say({ t: 'loaded', course: 'two' }); a.say({ t: 'start' });
    expect(starts).toEqual([{ slots: [b.id, -1, -2], course: 'two' }]); expect(a.last('room').players.find((p) => p.id === a.id)!.watching).toBe(true); a.say({ t: 'course', course: 'one' }); expect(room.course).toBe('two');
  });
  it('gives the result once, with the names of that moment, and goes on from there', () => {
    const { room } = game(), a = new Person(room), b = new Person(room, 'B'); for (const p of [a, b]) p.say({ t: 'loaded', course: 'one' }); a.say({ t: 'start' }); for (let n = 0; n < 10; n++) room.tick();
    expect(room.phase).toBe('results'); room.leave(b.id, b); room.tidy(Date.now() + 3000); expect(a.last('room').result).toEqual(['A', 'B', 'X', 'Y']); a.say({ t: 'bots', count: 0 }); a.say({ t: 'start' }); expect(room.phase).toBe('active'); expect(a.last('room').result).toBeNull();
  });
});
describe('a room where the host chooses what to play', () => {
  it('waits for everyone to be ready, and starts what was chosen', () => {
    const { room, starts } = game({ courses: undefined, choices: ['calm', 'storm'], usual: 0 }), a = new Person(room), b = new Person(room, 'B'); expect(a.last('room').course).toBe('calm');
    b.say({ t: 'course', course: 'storm' }); a.say({ t: 'course', course: 'other' }); expect(room.course).toBe('calm'); a.say({ t: 'course', course: 'storm' }); expect(b.last('room').course).toBe('storm'); expect(b.last('room').players[1]!.ready).toBe(false);
    a.say({ t: 'start' }); expect(room.phase).toBe('lobby'); b.say({ t: 'ready', on: true }); a.say({ t: 'start' }); expect(starts).toEqual([{ slots: [a.id, b.id], course: 'storm' }]); a.say({ t: 'course', course: 'calm' }); expect(room.course).toBe('storm');
  });
});
describe('a room', () => {
  it('lets people keep their mark, and gives bots the others', () => {
    const { room } = game(), a = new Person(room), b = new Person(room, 'B'), marks = () => a.last('room').players.map((p) => p.mark); expect(marks()).toEqual([0, 1, 3, 2]);
    room.leave(a.id, a); room.tidy(Date.now() + 3000); expect(b.mark).toBe(1); expect(new Person(room, 'C').mark).toBe(0);
  });
  it('waits as long as the game says', () => { const { room } = game(), a = new Person(room), b = new Person(room, 'B'), now = Date.now(); room.leave(b.id, b, now); room.tidy(now + 1900); expect(a.last('room').players[1]!.online).toBe(false); room.tidy(now + 2100); expect(a.last('room').players.some((p) => p.id === b.id)).toBe(false); });
  it('tells a copied tab from a page that was opened again', () => {
    const { room } = game(), a = new Person(room), { token } = a.last('you'); expect(new Person(room, 'A', token).id).not.toBe(a.id); a.heard -= 1000; expect(new Person(room, 'A', token).id).toBe(a.id);
  });
  it('has no place for watchers when the game wants none', () => { const { room } = game(), all = Array.from({ length: 5 }, () => new Person(room)); expect(all.map((p) => p.id)).toEqual([1, 2, 3, 4, 0]); });
  it('uses the keys of the game', () => {
    const { room } = game({ usual: 0 }), a = new Person(room); a.say({ t: 'loaded', course: 'one' }); a.say({ t: 'start' }); const { era } = a.last('room'); a.say({ t: 'keys', era, seq: 1, keys: [0] }); room.tick(); expect(room.match!.used).toEqual([4]); a.say({ t: 'keys', era, seq: 1, keys: [5] }); room.tick(); expect(room.match!.used).toEqual([5]);
  });
  it('draws lots for the places', () => { const first = new Set<number>(); for (let n = 0; n < 60; n++) { const { room, starts } = game({ shuffle: true }), a = new Person(room); a.say({ t: 'loaded', course: 'one' }); a.say({ t: 'start' }); expect([...starts[0]!.slots].sort()).toEqual([-1, -2, 1]); first.add(starts[0]!.slots[0]!); } expect(first.size).toBe(3); });
  it('speaks the messages of the game', () => {
    const heard: string[] = [], { mode } = game({ wire: { version: 3, read: () => null, write: (m, local) => (m.t === 'you' ? { hello: m.code, local } : null) } }), room = new Room('ABCDE', mode), line: Line = { heard: 0, send: (t) => heard.push(t), close() {} };
    room.join(line, 'A', null, true); expect(heard).toEqual(['{"hello":"ABCDE","local":true}']);
  });
});
