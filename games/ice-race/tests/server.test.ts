import { createServer, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runRooms } from '../../../arctic-engine/server/host.ts';
import type { Line } from '../../../arctic-engine/server/room.ts';
import { TAKEN_OVER, REFUSED } from '../../../arctic-engine/net/names.ts';
import { AWAY, easing, MODE, RaceMatch } from '../server/mode.ts';
import { PROTOCOL, type FromClient, type FromServer } from '../src/net/protocol.ts';
import { decode, encode, IDLE, LAPS, RATE, speedOf, unpack } from '../src/sim/race.ts';
import { HARBOUR } from '../src/sim/harbour.ts';
import { PACK_ICE } from '../src/sim/pack-ice.ts';
import { bot } from './bot.ts';
import { RaceRoom as Room } from './room.ts';

type Of<T extends FromServer['t']> = Extract<FromServer, { t: T }>;

class Fake implements Line {
  heard = Date.now(); closed = 0; all: FromServer[] = [];
  send(text: string) { this.all.push(JSON.parse(text) as FromServer); }
  close(code = 1000) { this.closed = code; }
  last<T extends FromServer['t']>(t: T) { return this.all.findLast((m) => m.t === t) as Of<T>; }
}
function party(count: number, computers = 0) {
  const room = new Room('ABCDE'), lines = Array.from({ length: count }, () => new Fake()), ids = lines.map((l, n) => room.join(l, `P${n}`, null)!);
  ids.forEach((id) => room.told(id, { t: 'ready', course: PACK_ICE.id })); room.told(ids[0]!, { t: 'computers', count: computers });
  return { room, lines, ids };
}

describe('computer bears', () => {
  it('wait for a player who is far behind, and never for one in front', () => {
    expect([-50, 0, 15].map((ahead) => easing(3, ahead))).toEqual([3, 3, 3]); expect(easing(3, 35)).toBe(24); expect(easing(3, 400)).toBe(45);
  });
  it('a player who uses the gas less than half of the time still races against them', () => {
    const slots = [-1, -2, 1, -3], m = new RaceMatch(PACK_ICE.id, slots, 1); let key = IDLE;
    while (!m.over) { const t = m.race.tick; if (t % 14 === 0) { const k = decode(bot(PACK_ICE, m.race.boats[2]!, 2, false, t)); key = encode(((t % 60) + 60) % 60 < 35 ? Math.min(0, k.gas) : k.gas, k.wheel, k.space, k.boost); } m.step(slots.map((id) => (id > 0 ? key : IDLE))); }
    const times = m.race.boats.map((b) => b.finish / RATE); expect(Math.min(...times)).toBeGreaterThan(0); expect(times[2]! - Math.min(...times)).toBeLessThan(15);
  });
  it('sail the rest at once when the host asks, and only after every player has finished', () => {
    const { room, ids } = party(2, 2), [host, guest] = ids as [number, number]; room.told(host, { t: 'start' }); const { boats } = room.race!, goal = LAPS * PACK_ICE.LENGTH, slots = (room as unknown as { slots: number[] }).slots, at = (id: number) => boats[slots.indexOf(id)]!;
    const ticks = (who: number) => { const from = room.race!.tick; room.told(who, { t: 'skip' }); room.tick(); return room.race!.tick - from; };
    while (room.race!.tick < 60) room.tick(); at(host).finish = 50; at(host).progress = goal; expect(ticks(host)).toBe(1);
    at(guest).finish = 55; at(guest).progress = goal; expect(ticks(guest)).toBe(1); expect(ticks(host)).toBeGreaterThan(1);
    let turns = 0; while (room.phase === 'active') { room.tick(); turns++; } expect(turns).toBeLessThan(60); expect(room.phase).toBe('results');
  });
  it('race as before when no player is left', () => {
    const m = new RaceMatch(PACK_ICE.id, [-1, 1], 1); m.leave(1); while (!m.over) m.step([IDLE, IDLE]); expect(m.race.boats[0]!.finish / RATE).toBeLessThan(105);
  });
});

describe('room', () => {
  it('takes eight players with their own colours and refuses the ninth', () => {
    const { room, lines } = party(8);
    expect(new Set(lines[0]!.last('room').players.map((p) => p.color)).size).toBe(8);
    expect(room.join(new Fake(), 'late', null)).toBeNull();
  });
  it('starts only for the host and only once someone has loaded', () => {
    const room = new Room('ABCDE'), [a, b] = [new Fake(), new Fake()].map((l, n) => room.join(l, `P${n}`, null)!) as [number, number];
    room.told(a, { t: 'start' }); expect(room.phase).toBe('lobby');
    room.told(a, { t: 'ready', course: PACK_ICE.id }); room.told(b, { t: 'ready', course: PACK_ICE.id });
    room.told(b, { t: 'start' }); expect(room.phase).toBe('lobby');
    room.told(a, { t: 'start' }); expect(room.phase).toBe('active');
  });
  it('fills up with as many computer bears as the host wants and there is room for', () => {
    const { room, lines, ids } = party(3, 7), seen = () => lines[1]!.last('room');
    expect(seen().players).toHaveLength(8); expect(new Set(seen().players.map((p) => p.color)).size).toBe(8); expect(seen().computers).toBe(7);
    room.told(ids[1]!, { t: 'computers', count: 0 }); expect(seen().computers).toBe(7);
    for (const count of [-1, 8, 1.5, '2']) room.told(ids[0]!, { t: 'computers', count: count as number }); expect(seen().computers).toBe(7);
    // People go before computers.
    room.join(new Fake(), 'late', null); expect(seen().players.filter((p) => p.computer)).toHaveLength(4);
  });
  it('lets one person race against computer bears, who drive to the finish by themselves', () => {
    const { room, lines, ids } = party(1, 4); let seq = 0;
    room.told(ids[0]!, { t: 'start' }); const { grid } = lines[0]!.last('room'); expect(grid).toHaveLength(5);
    for (let n = 0; n < 200 * RATE && room.phase === 'active'; n++) { room.told(ids[0]!, { t: 'keys', era: 2, seq: ++seq, keys: [bot(room.race!.course, room.race!.boats[grid.indexOf(ids[0]!)]!, 0, true)] }); room.tick(); lines[0]!.all.splice(0, lines[0]!.all.length - 5); }
    const { results } = lines[0]!.last('room');
    expect(results).toHaveLength(5); expect(results.every((r) => r.time! > 65 && r.time! < 125)).toBe(true); expect(new Set(results.map((r) => r.name)).size).toBe(5);
  });
  it('lets only the host choose the course, and waits until everyone has loaded it', () => {
    const { room, lines, ids } = party(2), seen = () => lines[1]!.last('room');
    room.told(ids[1]!, { t: 'course', course: HARBOUR.id }); expect(seen().course).toBe(PACK_ICE.id);
    for (const course of ['nowhere', 3, null]) room.told(ids[0]!, { t: 'course', course: course as string }); expect(seen().course).toBe(PACK_ICE.id);
    room.told(ids[0]!, { t: 'course', course: HARBOUR.id }); expect(seen().course).toBe(HARBOUR.id); expect(seen().players.some((p) => p.ready)).toBe(false);
    room.told(ids[0]!, { t: 'start' }); expect(room.phase).toBe('lobby');
    // News about the other course counts for that one only.
    room.told(ids[0]!, { t: 'ready', course: PACK_ICE.id }); expect(seen().players.some((p) => p.ready)).toBe(false);
    for (const id of ids) room.told(id, { t: 'ready', course: HARBOUR.id }); expect(seen().players.every((p) => p.ready)).toBe(true);
    // Back to a course that is already loaded.
    room.told(ids[0]!, { t: 'course', course: PACK_ICE.id }); expect(seen().players.every((p) => p.ready)).toBe(true); room.told(ids[0]!, { t: 'course', course: HARBOUR.id });
    room.told(ids[0]!, { t: 'start' }); expect(room.race!.course).toBe(HARBOUR);
    room.told(ids[0]!, { t: 'course', course: PACK_ICE.id }); expect(room.course).toBe(HARBOUR.id);
  });
  it('runs a whole race for eight and gives the results, then another race', () => {
    const { room, lines, ids } = party(8), seq = ids.map(() => 0);
    room.told(ids[0]!, { t: 'start' });
    const grid = lines[0]!.last('room').grid;
    for (let n = 0; n < 200 * RATE && room.phase === 'active'; n++) {
      grid.forEach((id, boat) => room.told(id, { t: 'keys', era: 2, seq: ++seq[boat]!, keys: [bot(room.race!.course, room.race!.boats[boat]!, (boat - 3.5) * 2)] }));
      room.tick();
      for (const l of lines) l.all.splice(0, l.all.length - 5);
    }
    expect(room.phase).toBe('results');
    const { results } = lines[3]!.last('room'), times = results.map((r) => r.time ?? Infinity);
    expect(results).toHaveLength(8);
    // Who did not reach the finish in time has no time, and comes last.
    expect(times).toEqual([...times].sort((a, b) => (a === b ? 0 : a - b)));
    expect(times[0]).toBeGreaterThan(LAPS * 20); expect(times[0]).toBeLessThan(Infinity);
    room.told(ids[0]!, { t: 'start' });
    expect(room.phase).toBe('active'); expect(room.race!.tick).toBeLessThan(0);
  });
  it('listens in the second race as in the first, and not to keys from before', () => {
    const { room, lines, ids } = party(1), go = () => { room.told(ids[0]!, { t: 'start' }); const { era } = lines[0]!.last('room'); room.told(ids[0]!, { t: 'keys', era: era - 1, seq: 60, keys: Array(60).fill(0) as number[] }); for (let n = 1; n <= 7 * RATE; n++) { room.told(ids[0]!, { t: 'keys', era, seq: n, keys: [encode(1, 0)] }); room.tick(); } return speedOf(room.race!.boats[0]!); };
    const first = go(); expect(first).toBeGreaterThan(3); room.phase = 'results'; expect(go()).toBeGreaterThan(first * 0.8);
  });
  it('gives no advantage to someone who sends keys faster than time passes', () => {
    const { room, lines, ids } = party(2);
    room.told(ids[0]!, { t: 'start' });
    // Without waves, as each boat meets its own.
    room.race!.course = { ...room.race!.course, sea: undefined };
    const cheat = lines[0]!.last('room').grid.indexOf(ids[0]!), honest = 1 - cheat;
    for (let n = 1; n <= 7 * RATE; n++) {
      room.told(ids[0]!, { t: 'keys', era: 2, seq: n * 5, keys: Array(5).fill(encode(1, 0)) as number[] });
      room.told(ids[1]!, { t: 'keys', era: 2, seq: n, keys: [encode(1, 0)] });
      room.tick();
    }
    expect(speedOf(room.race!.boats[cheat]!)).toBeLessThan(speedOf(room.race!.boats[honest]!) + 1);
  });
  it('ignores nonsense', () => {
    const { room, ids } = party(2);
    room.told(ids[0]!, { t: 'start' });
    for (const m of [{ t: 'keys' }, { t: 'keys', era: 2, seq: 1, keys: [99] }, { t: 'keys', era: 2, seq: 'x', keys: [1] }, { t: 'keys', era: 2, seq: 1, keys: Array(500).fill(1) }, { t: 'what' }, []]) room.told(ids[0]!, m as unknown as FromClient);
    const from = room.race!.boats.map(({ x, z }) => ({ x, z }));
    for (let n = 0; n < 300; n++) room.tick();
    // Only the waves move them a little.
    expect(room.race!.boats.every((b, n) => Math.hypot(b.x - from[n]!.x, b.z - from[n]!.z) < 2)).toBe(true);
  });
  it('lets someone come back to their own boat, stops their boat meanwhile, and passes the host on', () => {
    const { room, lines, ids } = party(2), token = lines[0]!.last('you').token;
    room.told(ids[0]!, { t: 'start' });
    room.leave(ids[0]!, lines[0]!);
    expect(lines[1]!.last('room').host).toBe(ids[1]);
    const back = new Fake();
    expect(room.join(back, 'P0', token)).toBe(ids[0]);
    expect(back.last('room').grid).toContain(ids[0]);
    expect(back.last('room').host).toBe(ids[0]);
  });
  it('keeps a boat for two seconds, counted from the last sign of life', () => {
    expect(AWAY).toBe(2000);
    for (const [away, same] of [[1900, true], [2100, false]] as const) {
      const { room, lines, ids } = party(3), token = lines[1]!.last('you').token, now = Date.now();
      room.told(ids[0]!, { t: 'start' });
      lines[1]!.heard = now - 1500; room.leave(ids[1]!, lines[1]!, now);
      room.tidy(now - 1500 + away);
      expect(room.join(new Fake(), 'P1', token) === ids[1]).toBe(same);
      expect(room.phase).toBe('active');
    }
  });
  it('gives a boat to the page that was opened again, and tells the first', () => {
    const { room, lines, ids } = party(1), again = new Fake(); lines[0]!.heard = Date.now() - 1000;
    expect(room.join(again, 'P0', lines[0]!.last('you').token)).toBe(ids[0]); expect(lines[0]!.closed).toBe(TAKEN_OVER);
  });
  it('treats a copied tab as another player', () => {
    const { room, lines, ids } = party(1);
    expect(room.join(new Fake(), 'copy', lines[0]!.last('you').token)).not.toBe(ids[0]);
  });
  it('ends the race when the others have left for good', () => {
    const { room, lines, ids } = party(3);
    room.told(ids[0]!, { t: 'start' });
    ids.forEach((id, n) => { if (n) room.leave(id, lines[n]!, 0); });
    room.tidy(60_000);
    room.leave(ids[0]!, lines[0]!, 0); room.tidy(60_000);
    for (let n = 0; n < 6 * RATE; n++) room.tick();
    expect(room.phase).toBe('results');
  });
});

describe('server', () => {
  let server: Server, stop: () => void, url: string;
  const open: WebSocket[] = [];
  beforeEach(async () => { server = createServer(); stop = runRooms(server, MODE); await new Promise<void>((r) => server.listen(0, '127.0.0.1', r)); url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`; });
  afterEach(async () => { open.splice(0).forEach((s) => s.close()); stop(); server.closeAllConnections(); await new Promise((r) => server.close(r)); });

  const client = async (race: string | null, name: string) => {
    const socket = new WebSocket(url), all: FromServer[] = [], say = (m: FromClient) => socket.send(JSON.stringify(m));
    open.push(socket);
    socket.onmessage = (e) => all.push(JSON.parse(e.data as string) as FromServer);
    await new Promise((r, no) => { socket.onopen = r; socket.onerror = no; });
    say({ t: 'join', v: PROTOCOL, race, name, token: null });
    const wait = async <T extends FromServer['t']>(t: T, test: (m: Of<T>) => boolean = () => true) => {
      for (let n = 0; n < 800; n++) { const m = all.findLast((o) => o.t === t && test(o as Of<T>)); if (m) return m as Of<T>; await new Promise((r) => setTimeout(r, 10)); }
      throw new Error(`no ${t}`);
    };
    return { socket, say, wait, all };
  };

  it('runs a race between two real connections that use the same link', async () => {
    const a = await client(null, 'Åsa 🐻'), { race, id } = await a.wait('you'), b = await client(race, 'Bo'), { id: other } = await b.wait('you');
    expect(other).not.toBe(id);
    a.say({ t: 'ready', course: PACK_ICE.id }); b.say({ t: 'ready', course: PACK_ICE.id }); a.say({ t: 'computers', count: 0 });
    const room = await a.wait('room', (m) => m.players.length === 2 && m.players.every((p) => p.ready));
    expect(room.players.map((p) => p.name)).toEqual(['Åsa 🐻', 'Bo']);
    a.say({ t: 'start' });
    const { grid } = await b.wait('room', (m) => m.phase === 'race'), begin = Date.now(), first = await b.wait('state');
    let seq = 0;
    const keys = setInterval(() => { seq += 3; a.say({ t: 'keys', era: 2, seq, keys: Array(3).fill(encode(1, 0)) as number[] }); }, 50);
    const later = await b.wait('state', (m) => m.tick > 90);
    clearInterval(keys);
    // The race runs in real time.
    expect((later.tick - first.tick) / RATE).toBeCloseTo((Date.now() - begin) / 1000, 0);
    const boats = later.boats.map(unpack);
    expect(boats[grid.indexOf(id)]!.progress).toBeGreaterThan(boats[grid.indexOf(other)]!.progress + 5);
    expect((await a.wait('state', (m) => m.ack > 0)).ack).toBeGreaterThan(100);
  }, 12_000);

  it('survives odd addresses and lines that break off', async () => {
    const port = Number(new URL(url).port), ask = (path: string) => new Promise<string>((done) => { let text = ''; const s = connect(port, '127.0.0.1', () => s.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`)); s.on('data', (d) => { text += d.toString(); }); s.on('close', () => done(text)); s.on('error', () => {}); });
    expect(await ask('//')).toContain('400');
    await new Promise<void>((done) => { const s = connect(port, '127.0.0.1', () => { s.write('GET /other HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\nx'); setTimeout(() => { s.resetAndDestroy(); setTimeout(done, 50); }, 30); }); s.on('error', () => {}); });
    expect((await (await client(null, 'ok')).wait('you')).race).toHaveLength(5);
  });

  it('hangs up on broken, unmasked and oversized messages and goes on for others', async () => {
    const port = Number(new URL(url).port), hello = 'GET /ws HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n';
    for (const bytes of [[0x81, 0x02, 0x7b, 0x7d], [0x81, 0xff, 0, 0, 0, 0, 0, 0, 0, 9], [0x81, 0xfe, 0xff, 0xff, 0, 0, 0, 0], [0x81, 0x81, 0, 0, 0, 0, 0x7b], [0x80, 0x80, 0, 0, 0, 0]]) {
      const answer = await new Promise<string>((done) => {
        let text = ''; const s = connect(port, '127.0.0.1', () => s.write(hello));
        s.on('data', (d) => { const fresh = !text; text += d.toString('latin1'); if (fresh) s.write(Buffer.from(bytes)); });
        s.on('close', () => done(text)); s.on('error', () => {});
      });
      expect(answer).toContain('s3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
      expect(answer).toContain('\x88\x02');
    }
    expect((await (await client(null, 'ok')).wait('you')).race).toHaveLength(5);
  });

  const closed = (s: WebSocket) => new Promise<number>((r) => { s.onclose = (e) => r(e.code); });
  it('turns away a page of another version, and says so', async () => {
    const s = new WebSocket(url), heard: string[] = []; open.push(s); s.onmessage = (e) => heard.push(e.data as string); const end = closed(s); await new Promise((r) => { s.onopen = r; });
    s.send(JSON.stringify({ t: 'join', race: null, name: 'old', token: null })); expect(await end).toBe(REFUSED); expect(JSON.parse(heard[0]!)).toEqual({ t: 'refused', reason: 'version' });
  });
  it('is closed to pages of another site', async () => {
    const port = Number(new URL(url).port), ask = (origin: string) => new Promise<string>((done) => { const s = connect(port, '127.0.0.1', () => s.write(`GET /ws HTTP/1.1\r\nHost: x\r\nOrigin: ${origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`)); s.once('data', (d) => { done(d.toString('latin1')); s.destroy(); }); s.on('error', () => {}); });
    expect(await ask('http://evil')).toContain('403'); expect(await ask('http://x')).toContain('101');
  });
  it('ends one race after an error, and not the others', async () => {
    const bad = await client(null, 'bad'), good = await client(null, 'good'); for (const c of [bad, good]) { await c.wait('you'); c.say({ t: 'ready', course: PACK_ICE.id }); await c.wait('room', (m) => m.players[0]!.ready); }
    const start = MODE.start; try { MODE.start = (...a) => { const m = start(...a); m.step = () => { throw new Error('planted'); }; return m; }; const end = closed(bad.socket); bad.say({ t: 'start' }); expect(await end).toBe(1011); } finally { MODE.start = start; }
    good.say({ t: 'start' }); await good.wait('state', (m) => m.tick > -230);
  });
});
