import type { Mode } from '../../common/server/room.ts';
import { newBot, think } from '../src/sim/bots.ts';
import { dismiss, newSurvival, packState, packTopology, ranking, step } from '../src/sim/survival.ts';

export interface Result { ranking: { bear: number; place: number; seconds: number }[]; draw: boolean; seconds: number; seed: number }
export const MODE: Mode = {
  max: 8, min: 2, usual: 7, bots: ['Siku', 'Aput', 'Miki', 'Ulva', 'Kallik', 'Tulok', 'Pim', 'Nanuq'],
  start(seed, bots) {
    const s = newSurvival(seed, bots.length), minds = bots.map((_, n) => newBot(seed, n));
    return {
      get tick() { return s.tick; }, get over() { return s.over; }, get rev() { return s.field.rev; },
      step(keys) { step(s, keys.map((k, n) => (bots[n] ? think(minds[n]!, s, n) : k))); },
      shapes: () => packTopology(s), state: () => packState(s), where: (n) => s.bears[n]!, leave: (n) => dismiss(s, n),
      result: (): Result => ({ ranking: ranking(s).map((r) => ({ bear: r.bear, place: r.place, seconds: Math.round((r.tick || s.tick) / 6) / 10 })), draw: s.winners.length > 1, seconds: Math.round(s.tick / 6) / 10, seed: s.seed }),
    };
  },
};
