import { expect, it } from 'vitest';
import { rooms, sockets } from '../../../arctic-engine/tests/server/rooms.ts';
import type { FromClient, FromServer } from '../../../arctic-engine/net/protocol.ts';
import { Room, type Line } from '../../../arctic-engine/server/room.ts';
import { MODE } from '../server/mode.ts';
import { TUNE } from '../src/sim/survival.ts';

rooms(MODE); sockets(MODE);

/** Always the same match; a room draws its seeds by lot. */
const SAME: typeof MODE = { ...MODE, start: (_seed, bots, _secret, setup) => MODE.start(7, bots, 7, setup) };
/** A room with this many players and as many bots as fit. Nobody presses a key. */
function match(people: number) {
  const room = new Room('ABCDE', SAME), all = Array.from({ length: people }, (_, n) => {
    const got: FromServer[] = [], line: Line = { heard: Date.now(), send: (text) => { got.push(JSON.parse(text) as FromServer); }, close() {} }, id = room.join(line, `P${n}`, null)!;
    return { got, say: (m: FromClient) => room.hear(id, line, m), out: () => (got.filter((m) => m.t === 'state').at(-1) as unknown as { w: { out: number[] } }).w.out[n]! > 0 };
  });
  all[0]!.say({ t: 'bots', count: 7 }); for (const p of all) p.say({ t: 'ready', on: true }); all[0]!.say({ t: 'start' });
  return { room, all };
}
it('the host can skip the rest once every player is out, and not before', () => {
  const { room, all } = match(2), [host, guest] = all as [typeof all[0], typeof all[0]]; let asked = 0;
  while (!(host.out() && guest.out())) { if (room.match!.tick % 60 === 0) { const { tick } = room.match!; host.say({ t: 'skip' }); room.tick(); expect(room.match!.tick).toBe(tick + 1); asked++; } else room.tick(); expect(room.phase).toBe('active'); }
  expect(asked).toBeGreaterThan(30);
  const from = room.match!.tick; guest.say({ t: 'skip' }); room.tick(); expect(room.match!.tick).toBe(from + 1);
  host.say({ t: 'skip' }); let ticks = 0; while (room.phase === 'active') { room.tick(); ticks++; }
  // Forty ticks of the match in one.
  expect(ticks).toBeLessThanOrEqual(Math.ceil((TUNE.cap * 60 - from) / 40)); expect(room.phase).toBe('results');
  const result = host.got.filter((m) => m.t === 'room').at(-1) as unknown as { result: { ranking: { place: number }[] } }; expect(result.result.ranking).toHaveLength(8); expect(Math.min(...result.result.ranking.map((r) => r.place))).toBe(1);
  host.say({ t: 'lobby' }); host.say({ t: 'bots', count: 7 }); guest.say({ t: 'ready', on: true }); host.say({ t: 'start' }); const { tick } = room.match!; room.tick(); expect(room.match!.tick).toBe(tick + 1);
}, 30_000);
