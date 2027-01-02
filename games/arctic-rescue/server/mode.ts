import type { Mode } from '../../../arctic-engine/server/room.ts';
import { missionOf, MISSIONS } from '../src/missions/mission.ts';
import { newCompanion, think } from '../src/sim/companions.ts';
import { known, newRescue, packState, packTopology, step, TUNE, withdraw, type Outcome } from '../src/sim/rescue.ts';

export interface Result { outcome: Outcome; mission: string; version: number; seconds: number; found: number; helps: number; saves: number; safe: number; bears: number; /** How many there were, were calmed and came home. */ cubs: number; calmed: number; cubsSafe: number; seed: number; secret: number }
export const MODE: Mode = {
  max: 4, min: 2, usual: 1, bots: ['Siku', 'Aput', 'Miki', 'Ulva'],
  choices: MISSIONS.map((m) => m.id),
  start(seed, bots, secret, { course }) {
    const s = newRescue(missionOf(course), seed, bots.length, secret), minds = bots.map(newCompanion); let used: number[] = bots.map(() => 0);
    return {
      get tick() { return s.tick; }, get over() { return s.over; }, get rev() { return s.field.rev; },
      // Computer bears get what players get: no cub that nobody has seen.
      get used() { return used; }, calls: () => minds.flatMap((m, n) => (m.calls ? [{ slot: n, what: m.calls }] : [])), minded: (n) => !!s.minded[n],
      step(keys) {
        // Someone who does nothing for long does not hold up the others: the computer plays that bear until a key comes.
        keys.forEach((k, n) => { if (bots[n]) return; s.quiet[n] = k || s.tick < 0 ? 0 : s.quiet[n]! + 1; s.minded[n] = s.quiet[n]! >= TUNE.idle; });
        const seen = known(s), played = bots.map((b, n) => b || s.minded[n]!); step(s, used = keys.map((k, n) => (played[n] ? think(minds[n]!, seen, n, played) : k)));
      },
      shapes: () => packTopology(s), state: () => packState(s), where: (n) => s.bears[n]!, leave: (n) => { withdraw(s, n); if (bots.every((b, k) => b || s.away[k])) { s.over = true; s.outcome = 'nobody-left'; } },
      result: (): Result => ({ outcome: s.outcome!, mission: s.mission.id, version: s.mission.version, seconds: Math.round(s.tick / 60), found: Math.round(s.stats.found / 60), helps: s.stats.helps, saves: s.stats.saves, safe: s.bears.filter((b, n) => !s.away[n] && b.on === s.shore).length, bears: s.away.filter((a) => !a).length, cubs: s.cubs.length, calmed: s.cubs.filter((c) => c.mode !== 'lost').length, cubsSafe: s.cubs.filter((c) => c.mode === 'safe').length, seed, secret }),
    };
  },
};
