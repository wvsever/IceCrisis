import type { Mode } from '../../common/server/room.ts';
import { LOST_CUB } from '../src/missions/mission.ts';
import { newCompanion, think } from '../src/sim/companions.ts';
import { newRescue, packState, packTopology, step, withdraw, type Outcome } from '../src/sim/rescue.ts';

export interface Result { outcome: Outcome; mission: string; version: number; seconds: number; found: number; helps: number; saves: number; safe: number; bears: number; cubSafe: boolean; seed: number }
export const MODE: Mode = {
  max: 4, min: 2, usual: 1, bots: ['Siku', 'Aput', 'Miki', 'Ulva'],
  start(seed, bots) {
    const s = newRescue(LOST_CUB, seed, bots.length), minds = bots.map(newCompanion);
    return {
      get tick() { return s.tick; }, get over() { return s.over; }, get rev() { return s.field.rev; },
      // Computer bears get what players get: no cub that nobody has seen.
      step(keys) { const seen = s.seen ? s : { ...s, cub: null }; step(s, keys.map((k, n) => (bots[n] ? think(minds[n]!, seen, n, bots) : k))); },
      shapes: () => packTopology(s), state: () => packState(s), where: (n) => s.bears[n]!, leave: (n) => { withdraw(s, n); if (bots.every((b, k) => b || s.away[k])) { s.over = true; s.outcome = 'nobody-left'; } },
      result: (): Result => ({ outcome: s.outcome!, mission: s.mission.id, version: s.mission.version, seconds: Math.round(s.tick / 60), found: Math.round(s.stats.found / 60), helps: s.stats.helps, saves: s.stats.saves, safe: s.bears.filter((b, n) => !s.away[n] && b.on === s.shore).length, bears: s.away.filter((a) => !a).length, cubSafe: s.cub.mode === 'safe', seed: s.seed }),
    };
  },
};
