import { centre, floeOf, gap, RATE, type Floe } from '../../../../arctic-engine/sim/floes.ts';
import { cross, route, shoreOf, towards } from '../../../../arctic-engine/sim/travel.ts';
import { encode, LEAP, type Walker } from '../../../../arctic-engine/sim/walker.ts';
import { HELPED, HOP } from './map.ts';
import { offer, TUNE, type Cub, type World } from './rescue.ts';

/** A computer bear. It knows what a player knows: where calls came from, not where the cub is. */
export interface Companion { /** Ice it goes to, and the way there. */ goal: number; way: number[]; look: number; /** Ticks without a person as guide. */ alone: number; /** The next piece on the way that it leads the cub, and when to think about that again. */ lead: number; again: number; /** Ticks beside a cub that nobody has calmed yet. */ met: number }
export const newCompanion = (): Companion => ({ goal: 0, way: [], look: 0, alone: 0, lead: 0, again: 0, met: 0 });
/** So long a computer bear leaves a cub that it found to a person who is free to come and calm it. */
export const PATIENCE = 25 * RATE;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const leapCost = (width: number, to: Floe) => (width > LEAP + 4 ? Infinity : 1 + width * 0.3 + (width > LEAP ? 8 : 0) + (to.crack ? 5 : 0));
const cubCost = (width: number, to: Floe) => (width > HELPED + 0.3 || to.crack ? Infinity : 1 + (width > HOP + 0.2 ? 6 : 0));

const resting = (w: World, cub: Cub) => w.shelters.some((p) => p.id === cub.body.on);
/** The cub that a computer bear cares for, or -1 when all are safe: the one it leads, and otherwise they share out those that no person leads. */
export function cares(w: World, n: number, bots: readonly boolean[]): number {
  const own = w.cubs.findIndex((c) => c?.guide === n && c.mode !== 'safe'); if (own >= 0) return own;
  const open = w.cubs.flatMap((c, k) => (c?.mode === 'safe' ? [] : [k])), free = open.filter((k) => { const g = w.cubs[k]?.guide ?? -1; return g < 0 || bots[g]; }), list = free.length ? free : open;
  return list.length ? list[bots.filter((b, k) => b && k < n && !w.away[k]).length % list.length]! : -1;
}
/** Are there people enough to take every cub that has no guide yet? */
export function leaves(w: World, bots: readonly boolean[]): boolean {
  const open = w.cubs.filter((c) => c?.mode !== 'safe' && (c?.guide ?? -1) < 0).length;
  const free = w.bears.filter((b, k) => !bots[k] && !w.away[k] && b.mode !== 'out' && !w.cubs.some((c) => c?.guide === k && c.mode !== 'safe')).length;
  return free >= open;
}
/** `bots` tells which bears are computers: people come first as guides. */
export function think(bot: Companion, w: World, n: number, bots: readonly boolean[]): number {
  const me = w.bears[n]!, { field, tick } = w;
  if (w.away[n] || tick < n * 20 || me.mode === 'out' || me.mode === 'climb') return 0;
  /** Over the ice to a place on the ice with this id. */
  const go = (id: number, x: number, z: number, near: number): number => {
    const target = floeOf(field, id); if (!target) return 0;
    if (me.mode === 'swim') { const to = shoreOf(field, me.x, me.z, tick, (f) => !f.crack) ?? target; return cross(me, field, to, tick); }
    if (me.mode === 'air') { const to = floeOf(field, bot.way[1] ?? 0); return to ? cross(me, field, to, tick) : 0; }
    if (me.on === id) return towards(me, x, z, near);
    if (bot.goal !== id || tick >= bot.look || bot.way[0] !== me.on || !floeOf(field, bot.way[1] ?? 0)) { bot.goal = id; bot.look = tick + 60; bot.way = route(field, me.on, leapCost, (f) => f.id === id) ?? []; }
    const to = floeOf(field, bot.way[1] ?? 0); return to ? cross(me, field, to, tick) : 0;
  };
  const wait = () => { const here = floeOf(field, me.on); if (me.mode === 'ground' && here?.crack) { const way = route(field, me.on, leapCost, (f) => !f.crack); const to = floeOf(field, way?.[1] ?? 0); if (to) { bot.way = way!; return cross(me, field, to, tick); } } return me.mode === 'swim' || me.mode === 'air' ? go(shoreOf(field, me.x, me.z, tick)?.id ?? 0, me.x, me.z, 1) : 0; };
  const home = () => (me.on === w.shore && me.z < -4 ? 0 : go(w.shore, me.x, -6 - n, 1));
  /** The nearest computer bear to a place does the work there. */
  const nearest = (at: Walker, except = -1, among: (k: number) => boolean = () => true) => w.bears.every((b, k) => k === n || k === except || !bots[k] || !among(k) || w.away[k] || b.mode === 'out' || flat(b, at) > flat(me, at) || (flat(b, at) === flat(me, at) && k > n));

  const tired = w.bears.findIndex((b, k) => k !== n && !w.away[k] && b.mode === 'out');
  if (tired >= 0 && nearest(w.bears[tired]!) && me.stamina > 25) {
    const b = w.bears[tired]!; if (flat(b, me) < TUNE.near) return encode({ act: true });
    const ice = shoreOf(field, b.x, b.z, tick)!; if (me.on !== ice.id && me.mode !== 'swim') return go(ice.id, b.x, b.z, 0);
    return towards(me, b.x, b.z, 1);
  }

  const which = cares(w, n, bots); if (which < 0) return home();
  const cub = w.cubs[which], call = w.calls[which], with_ = (k: number) => cares(w, k, bots) === which;
  if (!cub) { // Each one searches its own part, until a call tells more.
    const side = n % 2 ? 1 : -1, spread = Math.ceil(n / 2) * side; let x = spread * 24, z = Math.min(300, 30 + (tick / RATE) * 3.4);
    if (call && tick > 20 * RATE) { x = call.x + spread * Math.min(14, call.r); z = call.z; }
    // Where the cub seldom calls, one of them stands still to listen now and then.
    if (w.mission.calls > 10 && tick > 5 * RATE && me.mode === 'ground' && !floeOf(field, me.on)?.crack && n === bots.findIndex((b, k) => b && !w.away[k] && w.bears[k]!.mode === 'ground') && (!call || tick - call.tick > 9 * RATE)) return encode({ act: true });
    const at = shoreOf(field, x, z, tick, (f) => !f.crack)!, c = centre(field, at, tick); return go(at.id, c.x, c.z, 2);
  }
  if (cub.mode === 'lost') {
    const close = flat(me, cub.body) < 7; bot.met = close ? bot.met + 1 : 0;
    if (close && me.mode === 'ground' && bot.met < PATIENCE && leaves(w, bots)) return wait();
    if (!nearest(cub.body, -1, with_)) return flat(me, cub.body) > 9 && cub.body.on ? go(cub.body.on, cub.body.x, cub.body.z, 5) : wait(); return flat(me, cub.body) < TUNE.near - 0.6 && me.mode === 'ground' ? encode({ act: true }) : go(cub.body.on, cub.body.x, cub.body.z, 1.6);
  }

  bot.alone = cub.guide < 0 ? bot.alone + 1 : 0;
  if (cub.guide < 0 && nearest(cub.body, -1, with_)) { if (bot.alone > (bots.every((b, k) => b || w.away[k]) ? 30 : 15 * RATE) && flat(me, cub.body) < TUNE.near - 0.4) return encode({ act: true }); return cub.body.on ? go(cub.body.on, cub.body.x, cub.body.z, 1.8) : wait(); }
  const helpers = bots.some((b, k) => b && k !== cub.guide && with_(k) && !w.away[k] && w.bears[k]!.mode !== 'out');
  if (cub.mode === 'blocked' && helpers && cub.guide !== n && nearest(cub.body, cub.guide, with_)) return flat(me, cub.body) < TUNE.near - 0.5 && me.mode === 'ground' ? encode({ act: true }) : cub.body.on ? go(cub.body.on, cub.body.x, cub.body.z, 1.8) : wait();
  if (cub.guide === n && cub.mode === 'blocked' && !helpers) { // Alone with it: the guide helps it over from the other side, or goes back for it.
    if (offer(w, n)?.what === 'boost') return encode({ act: true });
    const to = floeOf(field, cub.next), from = floeOf(field, cub.body.on);
    if (to && from && me.on === to.id) { const g = gap(field, from, to, tick), c = centre(field, to, tick), l = Math.hypot(c.x - g.bx, c.z - g.bz) || 1; return towards(me, g.bx + ((c.x - g.bx) / l) * 0.7, g.bz + ((c.z - g.bz) / l) * 0.7, 0.3, true); }
    return cub.body.on ? go(cub.body.on, cub.body.x, cub.body.z, 1.8) : wait();
  }
  if (cub.guide === n) { // One piece of ice ahead of the cub, on a way that the cub can go.
    if (!cub.body.on) return wait();
    // A cold cub goes to the nearest shelter first and stays until it is warm.
    const cold = cub.warmth < 45 || (resting(w, cub) && cub.warmth < 92), here = cub.body.on;
    if (tick >= bot.again || bot.lead === here || !floeOf(field, bot.lead)) { bot.again = tick + 40; bot.lead = (cold ? route(field, here, cubCost, (f) => f.id === w.shore || w.shelters.some((p) => p.id === f.id)) : route(field, here, cubCost, (f) => f.id === w.shore))?.[1] ?? 0; }
    const to = bot.lead || (cold ? here : 0); if (!to) return here === w.shore ? home() : wait();
    if (me.on === to) { const f = floeOf(field, to)!, c = centre(field, f, tick); return to === w.shore ? home() : towards(me, c.x, c.z, 1.2, true); }
    const c = centre(field, floeOf(field, to)!, tick); return go(to, c.x, c.z, 1.5);
  }
  // Everyone else stays close behind the cub.
  if (cub.body.on === w.shore) return home();
  const d = flat(me, cub.body); return d > 7 && cub.body.on ? go(cub.body.on, cub.body.x, cub.body.z, 4) : wait();
}
