import type { Mode } from '../../../arctic-engine/server/room.ts';
import { newBot, think } from '../src/sim/bots.ts';
import { dismiss, newSurvival, packState, packTopology, ranking, step } from '../src/sim/survival.ts';

export interface Result { ranking: { bear: number; place: number; seconds: number }[]; draw: boolean; seconds: number; seed: number; secret: number }
export const MODE: Mode = {
  max: 8, min: 2, usual: 7, bots: ['Siku', 'Aput', 'Miki', 'Ulva', 'Kallik', 'Tulok', 'Pim', 'Nanuq'],
  start(seed, bots, secret) {
    const s = newSurvival(seed, bots.length, secret), minds = bots.map((_, n) => newBot(secret, n)); let used: number[] = bots.map(() => 0);
    return {
      get tick() { return s.tick; }, get over() { return s.over; }, get rev() { return s.field.rev; },
      get used() { return used; },
      step(keys) { step(s, used = keys.map((k, n) => (bots[n] ? think(minds[n]!, s, n) : k))); },
      shapes: () => packTopology(s), state: () => packState(s), where: (n) => s.bears[n]!, leave: (n) => dismiss(s, n), isOut: (n) => !!s.out[n],
      result: (): Result => ({ ranking: ranking(s).map((r) => ({ bear: r.bear, place: r.place, seconds: Math.round((r.tick || s.tick) / 6) / 10 })), draw: s.winners.length > 1, seconds: Math.round(s.tick / 6) / 10, seed, secret }),
    };
  },
};
