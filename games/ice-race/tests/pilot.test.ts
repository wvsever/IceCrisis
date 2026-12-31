import { describe, expect, it } from 'vitest';
import type { Line } from '../../../arctic-engine/server/room.ts';
import { Pilot } from '../src/net/pilot.ts';
import type { FromServer } from '../src/net/protocol.ts';
import { encode, RATE } from '../src/sim/race.ts';
import { PACK_ICE } from '../src/sim/pack-ice.ts';
import { bot } from './bot.ts';
import { RaceRoom as Room } from './room.ts';

/** Two players with a slow and uneven connection, in simulated time. */
function drive(delay: () => number, seconds: number) {
  const room = new Room('ABCDE'), mail: { at: number; go: () => void }[] = [], pilots = new Map<number, Pilot>(), ids: number[] = [];
  let now = 0; const later: number[] = [];
  // Messages wait for each other, as on a real connection.
  const post = (way: number, go: () => void) => { later[way] = Math.max(later[way] ?? 0, now + delay()); mail.push({ at: later[way]!, go }); };
  for (let n = 0; n < 2; n++) {
    let grid: number[] | null = null;
    const line: Line = { heard: 0, close() {}, send(text) { const m = JSON.parse(text) as FromServer; post(n, () => { if (m.t === 'room' && m.phase === 'race' && !grid) { grid = m.grid; pilots.set(n, new Pilot(PACK_ICE, grid.indexOf(ids[n]!))); } if (m.t === 'state') pilots.get(n)?.hear(m); }); } };
    ids.push(room.join(line, `P${n}`, null)!); room.told(ids[n]!, { t: 'ready', course: PACK_ICE.id });
  }
  room.told(ids[0]!, { t: 'start' });
  const jumps: number[] = [], apart: number[] = [];
  for (let tick = 0; tick < seconds * RATE; tick++) {
    now = tick / RATE;
    for (let n = 0; n < mail.length;) if (mail[n]!.at <= now) mail.splice(n, 1)[0]!.go(); else n++;
    for (const [n, p] of pilots) {
      if (!p.race) continue;
      const was = p.pose(p.mine, 1), b = p.race.boats[p.mine]!, key = bot(PACK_ICE, b, n ? 3 : -3);
      p.tick(key); p.settle(1 / RATE);
      const at = p.pose(p.mine, 1), v = p.race.boats[p.mine]!;
      if (p.race.tick > 60) jumps.push(Math.hypot(at.x - was.x, at.z - was.z) - Math.hypot(v.vx, v.vz) / RATE);
      const out = p.post(); if (out) post(2 + n, () => room.told(ids[n]!, { t: 'keys', era: 2, ...out }));
    }
    room.tick();
    const [a, b] = [pilots.get(0)?.race, pilots.get(1)?.race];
    if (a && b && room.race!.tick > 60) apart.push(a.tick - room.race!.tick);
  }
  return { room, jumps, apart, pilots };
}

describe('pilot', () => {
  it('drives smoothly with 80 ms each way and uneven delivery', () => {
    let seed = 3; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const { room, jumps, apart } = drive(() => 0.08 + random() * 0.03, 40);
    expect(room.race!.boats.every((b) => b.progress > 500)).toBe(true);
    expect(Math.max(...jumps.map(Math.abs))).toBeLessThan(0.45);
    // The picture is ahead of the server by about the time that keys need to get there, and stays so.
    expect(Math.max(...apart)).toBeLessThan(25); expect(Math.min(...apart)).toBeGreaterThanOrEqual(0);
  });
  it('waits when the server falls silent', () => {
    const p = new Pilot(PACK_ICE, 0); p.hear({ t: 'state', tick: 1, ack: 0, fish: [], seed: 1, great: [], keys: [4], boats: [[0, 0, 0, 5, 0, 0, 0, 0, 0, 0]] });
    for (let n = 0; n < 500; n++) p.tick(encode(1, 0));
    expect(p.race!.tick).toBe(61);
  });
});
