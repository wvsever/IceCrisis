import { centre, depth, floeOf, gap, packFloes, packShapes, RATE, unpackFloes, type Field, type Floe, type PackedFloe, type Rock } from '../../../../arctic-engine/sim/floes.ts';
import { cross, route, shoreOf, towards } from '../../../../arctic-engine/sim/travel.ts';
import { between, randomOf, type Random } from '../../../../arctic-engine/core/random.ts';
import { ADULT, AFLOAT, decode, encode, GRAVITY, makeRoom, newWalker, packWalker, unpackWalker, walk, type Body, type Walker } from '../../../../arctic-engine/sim/walker.ts';
import { missionOf, type Mission } from '../missions/mission.ts';
import { HELPED, HOP, newMap, reachable, type Break, type Place } from './map.ts';

export const RULES = 'arctic-rescue/1', COUNTDOWN = 4 * RATE;
/** Smaller and slower: it hops over narrow water by itself, and needs help with more. */
export const CUB: Body = { run: 2.4, walk: 1.3, swim: 1.3, jump: 5.9, climb: 60, reach: 0.35 };
/** A cub that gallops after its guide. */
const GALLOP: Body = { ...CUB, run: 4.4 };
export const TUNE = {
  /** Metres and ticks for calming the cub, helping it over, helping a bear, and taking over as guide. */ near: 3.2, /** From the other side of the water a cub is helped over from here: over the widest water, with both a step from the edge. */ across: 5.8, calm: 90, boost: 60, save: 90, hand: 25, /** Ticks before a cub that has a good guide changes to another one. */ keep: 5 * RATE,
  drain: 6, rest: 10, saved: 40,
  /** Points of warmth per second. Storm counts from 0 to 1. */ water: 1.1, storm: 0.22, shelter: 9, cubWater: 2.5, cubStorm: 0.55, cuddle: 0.12,
  shelterReach: 7, /** A cub that is colder than this looks for the lee of a shelter. */ cosy: 80, /** The cub is seen from here. */ sight: 17, /** Ticks that someone stands still to hear the cub, how much of the distance the place may be wrong, and by how many metres at least and at most. */ listen: 2 * RATE, heard: 0.12, close: 4, most: 20, /** Metres inside the shore that count as safe. */ inland: 1.2,
  /** Metres from its guide at which a cub starts to gallop, and how far from the edge it does. */ behind: 6, edge: 1.8,
  /** A cub that nobody has found does not get colder than this. */ patient: 35,
  /** Ticks without a key after which the computer plays someone's bear, until they press one. */ idle: 45 * RATE,
};
export type CubMode = 'lost' | 'follow' | 'wait' | 'blocked' | 'safe';
const CUB_MODES: readonly CubMode[] = ['lost', 'follow', 'wait', 'blocked', 'safe'];
/** How a cub is meant where a bear has its number. */
export const cubAt = (k: number) => -1 - k;
export type Outcome = 'rescued' | 'cub-lost' | 'bear-lost' | 'too-late' | 'nobody-left';
export interface Cub { body: Walker; mode: CubMode; warmth: number; /** Number of the bear it follows, or -1. */ guide: number; /** Ice it wants to go to next, or 0. */ next: number; key: number; /** Tick at which it got its guide. */ since: number; /** Someone has come near enough to see it. */ seen: boolean; /** The ice from which it was helped over last: it does not go back there after a guide who still has to follow. */ behind: number; /** Tick since which its guide has been standing on that ice, or 0. */ called: number }
/** Where a call came from, roughly. */
export interface Call { x: number; z: number; r: number; tick: number }
/** Someone who holds the button at something: the number of a bear, or `cubAt` of a cub. At its own number a bear listens. */
export interface Work { by: number; at: number; ticks: number; need: number }
/** What everyone may know. A cub is null until it is seen. */
export interface World {
  readonly mission: Mission; tick: number; field: Field; shore: number; shelters: Place[]; bears: Walker[]; warmth: number[]; /** Ticks left to help an exhausted bear, 0 when it needs none. */ window: number[]; /** Went away for good. */ away: boolean[]; /** Has to let go of the button before it does something new. */ spent: boolean[]; /** Played by the computer for someone who does nothing. */ minded: boolean[];
  cubs: (Cub | null)[]; /** The last call of each cub. */ calls: (Call | null)[]; work: Work[]; storm: number;
}
export interface Rescue extends World { cubs: Cub[]; readonly seed: number; breaks: Break[]; near: ReadonlyMap<number, readonly number[]>; random: Random; /** Ticks without a key, for each bear. */ quiet: number[]; /** Tick at which the last cub was calmed, helps given, bears saved. */ stats: { found: number; helps: number; saves: number; broken: number }; over: boolean; outcome: Outcome | null }

const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));
export function stormAt(m: Mission, seconds: number): number {
  const t = m.storm; if (seconds <= t[0]![0]) return t[0]![1];
  for (let n = 1; n < t.length; n++) { const [a, u] = t[n - 1]!, [b, v] = t[n]!; if (seconds < b) return u + ((v - u) * (seconds - a)) / (b - a); }
  return t[t.length - 1]![1];
}
/** Seconds that a guide stands on the ice behind a cub before it comes back. */
export const RETURN = 5;
/** A cold bear has less in it. */
export const most = (warmth: number) => 45 + warmth * 0.55;

export function newRescue(mission: Mission, seed: number, count: number, secret = seed): Rescue {
  const map = newMap(mission, seed, secret), tick = -COUNTDOWN;
  const bears = Array.from({ length: count }, (_, n) => newWalker((n - (count - 1) / 2) * 3, -7, 0, map.shore));
  return {
    tick, field: map.field, shore: map.shore, shelters: map.shelters, bears, warmth: bears.map(() => 100), window: bears.map(() => 0), away: bears.map(() => false), spent: bears.map(() => false), minded: bears.map(() => false),
    cubs: map.sites.map((site) => ({ body: newWalker(site.x, site.z + 0.8, Math.PI, site.id), mode: 'lost', warmth: 90, guide: -1, next: 0, key: 0, since: 0, seen: false, behind: 0, called: 0 })),
    calls: map.sites.map(() => null), work: [], storm: stormAt(mission, 0), mission, seed, breaks: map.breaks, near: map.near, random: randomOf(secret), quiet: bears.map(() => 0), stats: { found: 0, helps: 0, saves: 0, broken: 0 }, over: false, outcome: null,
  };
}

/** The same as browsers and computer bears may know it. */
export const known = (s: Rescue): World => ({ ...s, cubs: s.cubs.map((c) => (c.seen ? c : null)) });

/** The part that browsers may work out ahead for themselves: ice and bears move. */
export function advance(w: World, keys: readonly number[]) {
  w.tick++; const still = w.tick <= 0;
  w.bears.forEach((b, n) => { if (!w.away[n]) walk(b, ADULT, still || held(w, n) ? 0 : keys[n] ?? 0, w.field, w.tick); });
  if (!still) { const n = w.bears.flatMap((_, k) => (w.away[k] ? [] : [k])); makeRoom(n.map((k) => w.bears[k]!), n.map((k) => (held(w, k) ? 0 : keys[k] ?? 0)), w.field, w.tick); }
  const cubs = w.cubs.filter((c) => c !== null); for (const c of cubs) walk(c.body, gallops(w, c) ? GALLOP : CUB, c.key, w.field, w.tick);
  if (cubs.length > 1) makeRoom(cubs.map((c) => c.body), cubs.map((c) => c.key), w.field, w.tick);
}
/** The same in a browser, which also knows that its own bear stands still once it helps. */
export function foresee(w: World, keys: readonly number[]) {
  advance(w, keys);
  w.bears.forEach((_, n) => {
    const act = decode(keys[n] ?? 0).act, own = w.work.find((o) => o.by === n); if (!act) w.spent[n] = false;
    const o = act && !w.spent[n] ? offer(w, n) : null;
    if (own && (!o || o.at !== own.at || o.need !== own.need)) w.work = w.work.filter((k) => k !== own); else if (own) own.ticks = Math.min(own.need, own.ticks + 1);
    else if (o && !w.work.some((k) => k.at === o.at)) w.work.push({ by: n, at: o.at, ticks: 1, need: o.need });
  });
}
/** It gallops when its guide is well ahead, and slows down before the edge: it jumps from there as it always does. */
export function gallops(w: World, cub: Cub): boolean {
  const b = cub.body, guide = w.bears[cub.guide], f = floeOf(w.field, b.on); if (!guide || !f || cub.mode !== 'follow' || b.mode !== 'ground' || flat(guide, b) < TUNE.behind) return false;
  const c = centre(w.field, f, w.tick); return depth(f, b.x - c.x, b.z - c.z).d > TUNE.edge;
}
/** Who helps stands still while it takes. In the water it can go on swimming. */
const held = (w: World, n: number) => w.bears[n]!.mode === 'ground' && w.work.some((o) => o.by === n && o.ticks > 3);
export const isActive = (w: World, n: number) => !w.away[n];
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export const sheltered = (w: World, at: { x: number; z: number }) => w.shelters.some((s) => flat(s, at) < TUNE.shelterReach);
export function ashore(w: World, b: Walker): boolean { const f = floeOf(w.field, w.shore)!; return b.mode === 'ground' && b.on === w.shore && depth(f, b.x - f.x, b.z - f.z).d > TUNE.inland; }

/** What the button does for this bear now, or null. Help for a bear goes before the cub. */
export function offer(w: World, n: number): { at: number; what: 'calm' | 'boost' | 'save' | 'hand' | 'listen'; need: number } | null {
  const me = w.bears[n]; if (!me || w.away[n] || me.mode === 'out' || me.mode === 'climb' || me.mode === 'air') return null;
  let who = -1, least = TUNE.near + 0.6;
  w.bears.forEach((b, k) => { if (k !== n && !w.away[k] && b.mode === 'out') { const d = flat(b, me); if (d < least) { least = d; who = k; } } });
  if (who >= 0) return { at: who, what: 'save', need: TUNE.save };
  // The nearest cub that it can do something for.
  let best: ReturnType<typeof offer> = null; least = Infinity;
  w.cubs.forEach((cub, k) => { const o = cub?.seen ? forCub(w, n, cub, k) : null, d = cub ? flat(cub.body, me) : Infinity; if (o && d < least) { least = d; best = o; } });
  // Only the server has a cub that nobody has seen.
  return best ?? (me.mode === 'ground' && w.cubs.some((c) => !c?.seen) ? { at: n, what: 'listen', need: TUNE.listen } : null);
}
function forCub(w: World, n: number, cub: Cub, k: number): ReturnType<typeof offer> {
  const me = w.bears[n]!, at = cubAt(k), far = cub.mode === 'blocked' && me.on === cub.next ? TUNE.across : TUNE.near; if (cub.mode === 'safe' || flat(cub.body, me) > far || cub.body.mode === 'climb' || cub.body.mode === 'air') return null;
  if (cub.mode === 'lost') return { at, what: 'calm', need: TUNE.calm };
  if (cub.mode === 'blocked') return { at, what: 'boost', need: TUNE.boost };
  // A guide who can go on keeps the cub for a while, so two bears do not pull it to and fro.
  const guide = w.bears[cub.guide], good = guide && !w.away[cub.guide] && !w.minded[cub.guide] && guide.mode !== 'out' && flat(guide, cub.body) < 25;
  return cub.guide === n || (good && w.tick - cub.since < TUNE.keep) ? null : { at, what: 'hand', need: TUNE.hand };
}

/** One tick of the real thing: ice, bears, cub, help and strength, then how it stands. */
export function step(s: Rescue, keys: readonly number[]) {
  if (s.over) return;
  const next = s.tick + 1, { field } = s;
  if (next > 0) {
    s.storm = stormAt(s.mission, next / RATE);
    for (const b of s.breaks) if (next === b.tick) { const f = floeOf(field, b.id); if (f && !strands(s, f)) { f.crack = next; f.due = next + s.mission.breaks.warning * RATE; } }
    const n = field.floes.length; if (field.floes.some((f) => f.crack && next >= f.due)) { field.floes = field.floes.filter((f) => !f.crack || next < f.due); field.rev++; s.stats.broken += n - field.floes.length; }
    for (const c of s.cubs) c.key = mind(s, c);
  }
  advance(s, keys);
  if (s.tick <= 0) return;

  const every = s.mission.calls * RATE;
  s.cubs.forEach((cub, k) => {
    if (cub.seen) return; const near = Math.min(...s.bears.map((b, n) => (s.away[n] ? Infinity : flat(b, cub.body))));
    if (near < TUNE.sight) cub.seen = true;
    // From far away a call only tells roughly where. Two cubs call by turns.
    else if (s.tick % every === (60 + Math.round((every * k) / s.cubs.length)) % every) calls(s, k, clamp(near * 0.3, 6, 45));
  });
  help(s, keys);

  const cold = s.storm * s.mission.cold, seconds = 1 / RATE;
  s.bears.forEach((b, n) => {
    if (s.away[n]) return;
    const wet = b.mode === 'swim' || b.mode === 'out', warm = b.mode === 'ground' && (sheltered(s, b) || b.on === s.shore);
    s.warmth[n] = clamp(s.warmth[n]! + (warm ? TUNE.shelter : -(wet ? TUNE.water : 0) - cold * TUNE.storm) * seconds);
    if (b.mode === 'swim') b.stamina -= TUNE.drain * seconds; else if (b.mode === 'ground') b.stamina = Math.min(most(s.warmth[n]!), b.stamina + TUNE.rest * seconds);
    if (b.mode === 'swim' && b.stamina <= 0) { b.stamina = 0; b.mode = 'out'; b.since = 0; s.window[n] = s.mission.window * RATE; }
    else if (b.mode === 'out') s.window[n] = Math.max(0, s.window[n]! - 1);
  });
  for (const cub of s.cubs) if (cub.mode !== 'safe') {
    const c = cub.body, wet = c.mode === 'swim', warm = c.mode === 'ground' && (sheltered(s, c) || c.on === s.shore), close = s.bears.some((b, n) => !s.away[n] && flat(b, c) < 2.6);
    // Until it is found it only gets a little colder, and never too cold: the search has the time that the storm leaves.
    const least = cub.mode === 'lost' ? Math.min(cub.warmth, TUNE.patient) : 0;
    cub.warmth = clamp(cub.warmth + (warm && cub.mode !== 'lost' ? TUNE.shelter : -(wet ? TUNE.cubWater : 0) - cold * TUNE.cubStorm * (cub.mode === 'lost' ? 0.5 : 1) + (close && !wet ? TUNE.cuddle : 0)) * seconds, least);
  }
  judge(s);
}

/** A cub calls, and everyone hears where from, give or take `r` metres. The error comes from numbers that no browser can know. */
function calls(s: Rescue, k: number, r: number) { const { x, z } = s.cubs[k]!.body, a = between(s.random, 0, Math.PI * 2); s.calls[k] = { x: Math.round(x + Math.sin(a) * r * 0.6), z: Math.round(z + Math.cos(a) * r * 0.6), r: Math.round(r), tick: s.tick }; }

function help(s: Rescue, keys: readonly number[]) {
  const before = s.work, done: number[] = [], wants = s.bears.map((_, n) => (s.away[n] || !decode(keys[n] ?? 0).act ? null : offer(s, n))); s.work = [];
  s.bears.forEach((_, n) => {
    if (s.away[n] || !decode(keys[n] ?? 0).act) { s.spent[n] = false; return; } // Letting go starts it over.
    const o = wants[n]; if (!o || s.spent[n] || done.includes(o.at)) return;
    // One helps at a time: who already does, and otherwise the first.
    const other = before.find((w) => w.at === o.at && w.by !== n && decode(keys[w.by] ?? 0).act && offer(s, w.by)?.at === o.at);
    if (other || s.work.some((w) => w.at === o.at)) return;
    const was = before.find((w) => w.by === n && w.at === o.at && w.need === o.need), work: Work = { by: n, at: o.at, ticks: (was?.ticks ?? 0) + 1, need: o.need };
    if (work.ticks < work.need) { s.work.push(work); return; }
    if (o.what === 'save') { const b = s.bears[o.at]!; b.mode = 'swim'; b.since = 0; b.stamina = TUNE.saved; s.window[o.at] = 0; s.stats.saves++; }
    else if (o.what === 'listen') { const far = s.cubs.map((c) => (c.seen ? Infinity : flat(s.bears[n]!, c.body))), least = Math.min(...far); calls(s, far.indexOf(least), clamp(least * TUNE.heard * (1 + s.storm * 0.5), TUNE.close, TUNE.most)); }
    else if (o.what === 'boost') { if (!boost(s, s.cubs[cubAt(o.at)]!)) return; s.stats.helps++; }
    else { const cub = s.cubs[cubAt(o.at)]!; if (o.what === 'calm') { cub.seen = true; s.stats.found = s.tick; } cub.guide = n; cub.since = s.tick; cub.mode = 'follow'; cub.next = cub.behind = 0; }
    done.push(o.at);
  });
  // Whoever held the button for this has to let go before it means something else.
  wants.forEach((o, n) => { if (o && done.includes(o.at)) s.spent[n] = true; });
}
/** Throws the cub over the water, onto the ice it could not reach. */
function boost(s: Rescue, cub: Cub): boolean {
  const { field, tick } = s, to = floeOf(field, cub.next), from = floeOf(field, cub.body.on); if (!to || !from) return false;
  const g = gap(field, from, to, tick), c = centre(field, to, tick), l = Math.hypot(c.x - g.bx, c.z - g.bz) || 1, in_ = Math.min(1.2, l), x = g.bx + ((c.x - g.bx) / l) * in_, z = g.bz + ((c.z - g.bz) / l) * in_, b = cub.body;
  const vy = 5.4, time = (2 * vy) / GRAVITY; b.vx = (x - b.x) / time; b.vz = (z - b.z) / time; b.vy = vy; b.yaw = Math.atan2(b.vx, b.vz); b.on = 0; b.mode = 'air'; b.since = 0; cub.mode = 'follow'; cub.key = 0; cub.behind = from.id;
  return true;
}

const cubCost = (width: number, to: Floe) => (width > HELPED + 0.3 || to.crack ? Infinity : 1 + (width > HOP + 0.2 ? 6 : 0));
/** Whether a cub could not get to the shore any more without this ice. */
function strands(s: Rescue, f: Floe): boolean { return s.cubs.some((c) => strandsCub(s, c, f)); }
function strandsCub(s: Rescue, cub: Cub, f: Floe): boolean {
  const { near, field } = s, here = floeOf(field, cub.body.on) ?? shoreOf(field, cub.body.x, cub.body.z, s.tick), there = new Set(field.floes.filter((o) => !o.crack && o !== f).map((o) => o.id)); if (!here) return false;
  const gone = new Set([...near.keys()].filter((id) => !there.has(id))), home = reachable(near, s.shore, gone);
  // From ice that cracks itself it has to have somewhere to go.
  return !home.has(here.id) && !(here.crack || here === f ? near.get(here.id)!.some((id) => home.has(id)) : false);
}
/** What a cub does: it follows its guide from ice to ice, waits where it cannot go on, and gets out of the water by itself. */
function mind(s: Rescue, cub: Cub): number {
  const { field, tick } = s, me = cub.body;
  if (cub.guide >= 0 && s.away[cub.guide]) cub.guide = -1;
  if (me.mode === 'climb') return 0;
  if (me.mode === 'air') return cub.key;
  if (me.mode === 'swim') { // Out on ice from where it can go on, if there is any near.
    const gone = new Set([...s.near.keys()].filter((id) => { const f = floeOf(field, id); return !f || !!f.crack; })), home = reachable(s.near, s.shore, gone);
    const to = shoreOf(field, me.x, me.z, tick, (f) => home.has(f.id)) ?? shoreOf(field, me.x, me.z, tick); return to ? cross(me, field, to, tick) : 0; }
  if (cub.mode === 'lost' || cub.mode === 'safe') return 0;
  const here = floeOf(field, me.on); if (!here) return 0;
  // On the shore it goes on by itself, away from the edge.
  if (here.id === s.shore) { cub.next = 0; cub.mode = 'follow'; return me.z > -3 ? towards(me, me.x, -5, 0) : 0; }
  const guide = cub.guide >= 0 ? s.bears[cub.guide]! : null;
  // Off cracked ice first, guide or not.
  const flee = !!here.crack;
  if (tick % 15 === 0 || !floeOf(field, cub.next)) {
    let goal = guide ? guide.on || shoreOf(field, guide.x, guide.z, tick)?.id || 0 : 0;
    if (here.id === cub.behind) cub.behind = 0;
    // A guide who stays on the ice that it came from wants it back.
    cub.called = goal && goal === cub.behind ? cub.called || tick : 0; if (cub.called && tick - cub.called > RETURN * RATE) cub.behind = cub.called = 0;
    if (goal !== cub.behind) cub.behind = goal && goal !== here.id ? 0 : cub.behind; else goal = 0;
    // A guide who comes back to push it over does not change where it wants to go.
    const over = goal === here.id && flat(me, guide!) < 9 ? floeOf(field, cub.next) : null, push = !!over && !over.crack && gap(field, here, over, tick).width > HOP + 0.2;

    if (goal === here.id) goal = 0;
    if (!push) {
    const way = goal ? route(field, here.id, cubCost, (f) => f.id === goal) : null, out = !way && flee ? route(field, here.id, cubCost, (f) => f.id !== here.id) : null;
    // A step that it is taking is not given up for another one that is as good.
    cub.next = (way ?? out)?.[1] ?? 0;
    cub.mode = cub.next ? (cub.mode === 'blocked' ? 'blocked' : 'follow') : goal || !guide ? 'wait' : 'follow';
    }
  }
  const to = floeOf(field, cub.next);
  // On the ice of a shelter it goes into the lee by itself, as long as it is not warm.
  if (!to && cub.warmth < TUNE.cosy) { const lee = s.shelters.find((p) => p.id === here.id); if (lee && flat(me, lee) > TUNE.shelterReach - 1.2) { const c = centre(field, here, tick); return towards(me, c.x + lee.x - here.x, c.z + lee.z - here.z, TUNE.shelterReach - 1.5, true); } if (lee) return 0; }
  if (!to) { if (!guide || guide.on !== me.on) return 0; const d = flat(me, guide); return d > 2.4 ? towards(me, guide.x, guide.z, 0, d < 4) : 0; }
  const g = gap(field, here, to, tick);
  if (g.width > HOP + 0.2) { // To the edge, and there it needs a push.
    const c = centre(field, here, tick), l = Math.hypot(c.x - g.ax, c.z - g.az) || 1, x = g.ax + ((c.x - g.ax) / l) * 0.8, z = g.az + ((c.z - g.az) / l) * 0.8, there = Math.hypot(x - me.x, z - me.z) < 0.6;
    cub.mode = there ? 'blocked' : 'follow'; return there ? encode({}) : towards(me, x, z, 0.4);
  }
  cub.mode = 'follow';
  return cross(me, field, to, tick);
}

/** Success needs every cub and every bear safe at the end of the tick, and counts before the time does. A loss counts before both. */
function judge(s: Rescue) {
  const active = s.bears.flatMap((_, n) => (s.away[n] ? [] : [n])), end = (o: Outcome) => { s.over = true; s.outcome = o; };
  if (!active.length) return end('nobody-left');
  for (const c of s.cubs) if (c.mode !== 'lost' && c.mode !== 'safe' && ashore(s, c.body)) c.mode = 'safe';
  if (s.cubs.some((c) => c.warmth <= 0)) return end('cub-lost');
  if (active.some((n) => s.bears[n]!.mode === 'out' && s.window[n] === 0)) return end('bear-lost');
  if (s.cubs.every((c) => c.mode === 'safe') && active.every((n) => ashore(s, s.bears[n]!))) return end('rescued');
  if (s.tick >= s.mission.cap * RATE) end('too-late');
}
/** Someone who does not come back leaves the mission: the others go on without waiting for them. */
export function withdraw(s: Rescue, n: number) { s.away[n] = true; s.window[n] = 0; s.work = s.work.filter((w) => w.by !== n && w.at !== n); for (const c of s.cubs) if (c.guide === n) c.guide = -1; if (s.tick > -COUNTDOWN) judge(s); }

// Over the line. The seed, the breaks to come and a cub that nobody has seen stay with the server.
export interface Shapes { mission: string; floes: PackedFloe[]; sway: number; shore: number; shelters: Place[]; rocks: readonly Rock[] }
export interface State { floes: number[]; bears: number[][]; warmth: number[]; window: number[]; away: number[]; cubs: ([body: number[], mode: number, warmth: number, guide: number, next: number, key: number, since: number] | null)[]; spent: number[]; minded: number[]; calls: ([number, number, number, number] | null)[]; work: [number, number, number, number][]; storm: number }
export const packTopology = (s: Rescue): Shapes => ({ mission: s.mission.id, floes: packShapes(s.field), sway: s.field.sway, shore: s.shore, shelters: s.shelters, rocks: s.field.rocks ?? [] });
const tenth = (v: number) => Math.round(v * 10) / 10;
export const packState = (s: Rescue): State => ({
  floes: packFloes(s.field), bears: s.bears.map(packWalker), warmth: s.warmth.map(tenth), window: [...s.window], away: s.away.map(Number),
  cubs: s.cubs.map((c) => (c.seen ? [packWalker(c.body), CUB_MODES.indexOf(c.mode), tenth(c.warmth), c.guide, c.next, c.key, c.since] : null)), spent: s.spent.map(Number), minded: s.minded.map(Number),
  calls: s.calls.map((c) => c && [c.x, c.z, c.r, c.tick]), work: s.work.map((w) => [w.by, w.at, w.ticks, w.need]), storm: Math.round(s.storm * 1000) / 1000,
});
export const unpack = (tick: number, rev: number, t: Shapes, s: State): World => ({
  mission: missionOf(t.mission), tick, field: { floes: unpackFloes(t.floes, s.floes), rev, nextId: 0, sway: t.sway, spread: 0, rocks: t.rocks }, shore: t.shore, shelters: t.shelters, bears: s.bears.map(unpackWalker), warmth: [...s.warmth], window: [...s.window], away: s.away.map(Boolean),
  cubs: s.cubs.map((c) => c && { body: unpackWalker(c[0]), mode: CUB_MODES[c[1]]!, warmth: c[2], guide: c[3], next: c[4], key: c[5], since: c[6], seen: true, behind: 0, called: 0 }), spent: s.spent.map(Boolean), minded: s.minded.map(Boolean),
  calls: s.calls.map((c) => c && { x: c[0], z: c[1], r: c[2], tick: c[3] }), work: s.work.map(([by, at, ticks, need]) => ({ by, at, ticks, need })), storm: s.storm,
});
export const isAfloat = (w: Walker) => w.y <= AFLOAT + 0.01;
