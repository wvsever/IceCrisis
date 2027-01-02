import { networkInterfaces } from 'node:os';
import type { Match, Mode, Wire } from '../../../arctic-engine/server/room.ts';
import type { FromClient as Heard, FromServer as Said, Player as Someone } from '../../../arctic-engine/net/protocol.ts';
import { COLORS, PROTOCOL, type FromClient, type FromServer, type Phase, type Player, type Result } from '../src/net/protocol.ts';
import { autopilot } from '../src/sim/autopilot.ts';
import { COURSES, courseOf } from '../src/sim/courses.ts';
import { decode, encode, IDLE, isControl, LAST_CALL, MAX_PLAYERS, newRace, pack, ranking, RATE, step, type Race } from '../src/sim/race.ts';

/** A boat waits this many milliseconds for someone who lost the connection or reloads the page. */
export const AWAY = 2000;
const LONGEST = 8 * 60 * RATE;

/** The computer bears, best first: name, line through the channel in metres to the right, whether it drifts, and for how many ticks of every 60 it lets go of the gas. */
const COMPUTERS = [['Siku', 2, true, 3], ['Aput', -4, true, 11], ['Miki', 5, false, 0], ['Ulva', -1, true, 18], ['Kallik', -6, false, 5], ['Tulok', 3.5, true, 24], ['Pim', 0, false, 14]] as const;

/** Metres that a computer bear may be ahead of the nearest player before it takes it easier, and after how many more it only uses the gas for a quarter of the time. */
const WAITS = { from: 15, over: 40, most: 45 };
/** For how many ticks of every 60 a computer bear lets go of the gas, when it is this far ahead of the nearest player. Nobody gets extra speed: it only waits. */
export const easing = (rest: number, ahead: number) => rest + (WAITS.most - rest) * Math.min(1, Math.max(0, (ahead - WAITS.from) / WAITS.over));

/** Addresses of this computer on its networks. */
export const addresses = () => Object.values(networkInterfaces()).flatMap((list) => list ?? []).filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map((a) => a.address);

/** One race, for the shared room. `slots` are the players on the grid; below zero is a computer bear. */
export class RaceMatch implements Match {
  readonly race: Race; readonly rev = 0; over = false; used: number[];
  private readonly slots: readonly number[]; private readonly gone = new Set<number>(); private readonly crewKeys = new Map<number, number>(); private firstFinish = 0;
  constructor(course: string, slots: readonly number[], seed: number) { this.slots = slots; this.race = newRace(courseOf(course)!, slots.length, seed); this.used = slots.map(() => IDLE); }
  get tick() { return this.race.tick; }
  /** How many metres a boat is ahead of the player nearest to it. Zero when none is racing. */
  private ahead(boat: number) {
    const { boats } = this.race, at = boats[boat]!.progress; let nearest = Infinity, ahead = 0;
    this.slots.forEach((id, n) => { const d = at - boats[n]!.progress; if (id > 0 && !this.gone.has(n) && !boats[n]!.finish && Math.abs(d) < nearest) { nearest = Math.abs(d); ahead = d; } });
    return ahead;
  }
  private steer(boat: number, id: number) {
    const { race } = this, [, line, drift, rest] = COMPUTERS[-1 - id]!, now = race.tick + id * 23;
    // It looks up a few times a second, like people do.
    if (now % 5 === 0 || !this.crewKeys.has(id)) { const pause = easing(rest, this.ahead(boat)), { gas, wheel, space, boost } = decode(autopilot(race.course, race.boats[boat]!, line, drift, race.tick)); this.crewKeys.set(id, encode(((now % 60) + 60) % 60 < pause ? Math.min(0, gas) : gas, wheel, space, boost && pause < WAITS.most)); }
    return this.crewKeys.get(id)!;
  }
  step(keys: readonly number[]) {
    const { race, slots } = this; step(race, this.used = slots.map((id, n) => (id < 0 ? this.steer(n, id) : keys[n]!)));
    const done = race.boats.filter((b) => b.finish);
    if (done.length && !this.firstFinish) this.firstFinish = race.tick;
    // Computer bears are only worth waiting for while someone sees them.
    const waiting = slots.some((id, n) => id > 0 && !this.gone.has(n)) && race.boats.some((b, n) => !b.finish && !this.gone.has(n));
    // A moment to see the last one cross the line.
    this.over = (!waiting && race.tick > Math.max(0, ...done.map((b) => b.finish)) + RATE) || (!!this.firstFinish && race.tick > this.firstFinish + LAST_CALL) || race.tick > LONGEST;
  }
  shapes() { return null; }
  state() { const { boats, fish, seed, great } = this.race; return { boats: boats.map(pack), fish, seed, great }; }
  result(players: readonly (Someone | null)[]): Result[] { return ranking(this.race.boats).map((n) => { const p = players[n], b = this.race.boats[n]!; return { id: this.slots[n]!, name: p?.name ?? 'Left the race', color: p?.mark ?? 5, time: b.finish ? b.finish / RATE : null }; }); }
  leave(slot: number) { this.gone.add(slot); }
  isOut(slot: number) { return !!this.race.boats[slot]!.finish; }
  where(slot: number) { return this.race.boats[slot]!; }
}

const PHASES: Record<Extract<Said, { t: 'room' }>['phase'], Phase> = { lobby: 'lobby', active: 'race', results: 'results' };
/** The messages of Ice Race are its own; the room speaks those of the engine. */
export const WIRE: Wire = {
  version: PROTOCOL,
  read(message): Heard | null {
    const m = message as FromClient;
    switch (m.t) {
      case 'join': return { t: 'join', v: m.v, code: m.race, name: m.name, token: m.token };
      case 'ready': return { t: 'loaded', course: m.course };
      case 'course': return { t: 'course', course: m.course };
      case 'computers': return { t: 'bots', count: m.count };
      case 'start': case 'skip': case 'keys': return m;
      default: return null;
    }
  },
  write(m, local): FromServer | null {
    switch (m.t) {
      case 'you': return { t: 'you', id: m.id, token: m.token, race: m.code, addresses: local ? addresses() : [] };
      case 'room': return { t: 'room', era: m.era, phase: PHASES[m.phase], host: m.host, computers: m.bots, course: m.course!, players: m.players.map(({ id, name, mark, ready, online, bot }): Player => ({ id, name, color: mark, ready, online, ...(bot && { computer: true }) })), results: (m.result ?? []) as Result[], grid: m.slots };
      case 'state': return { t: 'state', tick: m.tick, ack: m.ack, ...(m.w as ReturnType<RaceMatch['state']>), keys: m.keys };
      case 'refused': return m.reason === 'removed' ? null : { t: 'refused', reason: m.reason };
      default: return null;
    }
  },
};
export const MODE: Mode = {
  max: MAX_PLAYERS, min: 1, usual: 3, bots: COMPUTERS.map(([name]) => name), watchers: 0, marks: COLORS.length, shuffle: true, wire: WIRE,
  get courses() { return COURSES.map((c) => c.id); },
  keys: { idle: IDLE, is: isControl, once: 0 },
  // Pings four times a second: a copied tab is told from a reload by whether the first one still answers.
  wait: { grace: AWAY, silent: AWAY, beat: 250, empty: 30_000 }, copies: 700,
  start: (seed, _bots, _secret, { slots, course }) => new RaceMatch(course, slots, seed),
};
