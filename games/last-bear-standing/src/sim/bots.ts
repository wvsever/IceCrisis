import { areaOf, centre, depth, floeOf, gap, nearby, RATE, type Floe } from '../../../../arctic-engine/sim/floes.ts';
import { next, randomOf, type Random } from '../../../../arctic-engine/core/random.ts';
import { cross, shoreOf, towards } from '../../../../arctic-engine/sim/travel.ts';
import { LEAP } from '../../../../arctic-engine/sim/walker.ts';
import type { World } from './survival.ts';

/** A computer bear. It sees what a player sees, and answers with the same keys. */
export interface Bot { random: Random; /** The ice it wants to reach. */ goal: number; /** Tick at which it looks around again. */ look: number; /** How slow it is to react, in ticks. */ slow: number; /** Where it strolls on its ice. */ x: number; z: number; key: number }
export const newBot = (seed: number, n: number): Bot => { const random = randomOf(seed + n * 7919); return { random, goal: 0, look: 0, slow: 12 + Math.floor(next(random) * 40), x: 0, z: 0, key: 0 }; };

export function think(bot: Bot, world: World, n: number): number {
  const { field, tick } = world, me = world.bears[n]!;
  if (world.out[n] || tick < 0) return 0;
  const left = (f: Floe) => (f.crack ? (f.due - tick) / RATE : 60), crowd = (f: Floe) => world.bears.filter((b, k) => k !== n && !world.out[k] && b.on === f.id).length;
  const worth = (f: Floe) => Math.min(60, areaOf(f)) * 0.5 + Math.min(left(f), 8) * 9 - crowd(f) * 9 - Math.hypot(f.x, f.z) * 0.35 + (world.fish.some((o) => o.on === f.id) ? (100 - me.stamina) * 0.4 : 0);

  if (me.mode === 'air' || me.mode === 'climb') { const to = floeOf(field, bot.goal); return to && me.mode === 'air' ? cross(me, field, to, tick) : bot.key; }
  if (me.mode === 'swim') {
    if (tick >= bot.look || !floeOf(field, bot.goal)) { bot.look = tick + 30; bot.goal = (shoreOf(field, me.x, me.z, tick, (f) => left(f) > 1.5 && areaOf(f) > 6) ?? shoreOf(field, me.x, me.z, tick, (f) => areaOf(f) > 3))?.id ?? 0; }
    const to = floeOf(field, bot.goal); return to ? cross(me, field, to, tick) : towards(me, 0, 0, 3);
  }

  const here = floeOf(field, me.on); if (!here) return bot.key;
  if (tick >= bot.look) {
    bot.look = tick + bot.slow + Math.floor(next(bot.random) * 30);
    let best = here, most = worth(here) + 14;
    for (const f of field.floes) { if (f === here || !nearby(field, here, f, tick, LEAP)) continue; const g = gap(field, here, f, tick).width; if (g > LEAP) continue; const w = worth(f) - g * 3 + next(bot.random) * 8; if (w > most) { most = w; best = f; } }
    bot.goal = best.id;
    const a = next(bot.random) * Math.PI * 2, r = here.r * here.scale * 0.35 * next(bot.random); bot.x = Math.sin(a) * r; bot.z = Math.cos(a) * r;
  }
  const to = floeOf(field, bot.goal);
  if (to && to !== here) return bot.key = cross(me, field, to, tick);
  const c = centre(field, here, tick), fish = world.fish.find((f) => f.on === here.id && depth(here, f.x, f.z).d > 0.3);
  if (fish && me.stamina < 95) return bot.key = towards(me, c.x + fish.x, c.z + fish.z, 0.2);
  return bot.key = towards(me, c.x + bot.x, c.z + bot.z, 1.2, true);
}
