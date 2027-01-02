import { areaOf, centre, depth, floeOf, gap, nearby, packFloes, packShapes, RATE, split, unpackFloes, type Field, type Floe, type PackedFloe } from '../../../../arctic-engine/sim/floes.ts';
import { between, next, pick, randomOf, type Random } from '../../../../arctic-engine/core/random.ts';
import { ADULT, LEAP, makeRoom, newWalker, packWalker, unpackWalker, walk, type Walker } from '../../../../arctic-engine/sim/walker.ts';
import { newArena, SLOTS } from './arena.ts';

export const RULES = 'last-bear-standing/1';
/** The bears wait this long before it starts; the ticks before that are below zero. */
export const COUNTDOWN = 4 * RATE;
export const TUNE = {
  /** Seconds, and how much of the ice at the start is left then. */
  ice: [[0, 1], [15, 1], [30, 0.88], [60, 0.55], [100, 0.2], [130, 0.09], [150, 0.06], [210, 0.03], [270, 0]],
  /** Seconds after which it is a draw between everyone who is left. */ cap: 300,
  /** Seconds between the first crack and the break, early and late. */ warning: [5, 3] as const,
  /** Points per second that the water takes and that standing on ice gives back, after so many seconds. From two minutes on the cold takes strength on the ice too. Otherwise everyone is rested in the last minute, and the last bears go out within a second of each other, by luck. */
  drain: [[0, 10], [60, 17], [120, 22], [180, 26]], rest: [[0, 3], [60, 0.8], [120, 0], [150, -0.6], [210, -1.4]], /** On cracked ice a bear rests this much less; the cold is the same there. */ uneasy: 0.4, /** What a jump costs. It never takes the last points. */ jump: 2,
  fish: { points: 25, every: 9, most: 4, until: 245, reach: 1.1 },
  /** Ice bigger than this breaks in two; smaller ice goes. */ splits: 30, /** From this second on it does not break, but melts away in the time of its warning. */ melts: 235,
  /** Until this second nobody loses their ice without other ice within a leap. */ fair: 60,
};
export interface Fish { id: number; /** The ice it lies on and where on it. */ on: number; x: number; z: number }
/** What everyone may know. */
export interface World { tick: number; field: Field; bears: Walker[]; fish: Fish[]; /** Tick at which each bear was out, or 0. */ out: number[]; /** Square metres of ice at the start. */ readonly area: number }
/** What only the server knows. */
export interface Survival extends World { readonly seed: number; random: Random; nextFish: number; fishId: number; load: Map<number, number>; over: boolean; /** Bears that are still in at the end; more than one is a draw. */ winners: number[] }

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Reads a table of [seconds, value]. */
export function at(table: readonly (readonly number[])[], seconds: number): number {
  if (seconds <= table[0]![0]!) return table[0]![1]!;
  for (let n = 1; n < table.length; n++) { const [t, v] = table[n]!, [u, w] = table[n - 1]!; if (seconds < t!) return mix(w!, v!, (seconds - u!) / (t! - u!)); }
  return table[table.length - 1]![1]!;
}
/** Whether standing on the ice costs strength by now. */
export const freezing = (tick: number) => at(TUNE.rest, tick / RATE) < 0;
/** The part of the ice that is left. */
export const icePart = (w: World) => w.field.floes.reduce((a, f) => a + areaOf(f), 0) / w.area;
/** The part of the ice that should be left after these seconds. */
export const iceLeft = (seconds: number) => at(TUNE.ice, seconds);
export const PHASES = ['Exploration', 'Fracture', 'Survival', 'Critical', 'Sudden death'] as const;
export const phaseOf = (tick: number) => PHASES[Math.min(4, Math.max(0, Math.floor(tick / RATE / 60)))]!;

/** The ice comes from `seed`, and what happens to it from `secret`: nobody can work out the one from the other. */
export function newSurvival(seed: number, count: number, secret = seed): Survival {
  const { field, starts } = newArena(seed), random = randomOf(secret);
  // Which bear gets which place is drawn as well.
  const places = Array.from({ length: SLOTS }, (_, k) => k); for (let n = SLOTS - 1; n > 0; n--) { const k = pick(random, n + 1); [places[n], places[k]] = [places[k]!, places[n]!]; }
  const tick = -COUNTDOWN, bears = Array.from({ length: count }, (_, n) => { const f = floeOf(field, starts[places[n]!]!)!, c = centre(field, f, tick); return newWalker(c.x, c.z, Math.atan2(-c.x, -c.z), f.id); });
  return { tick, field, bears, fish: [], out: bears.map(() => 0), seed, random, area: field.floes.reduce((a, f) => a + f.area, 0), nextFish: 6 * RATE, fishId: 1, load: new Map(), over: false, winners: [] };
}

/** The part of a tick that browsers may work out ahead for themselves: the ice drifts and the bears move. Nothing here is final. */
export function advance(world: World, keys: readonly number[]) {
  world.tick++;
  const still = world.tick <= 0;
  world.bears.forEach((b, n) => { if (!world.out[n]) walk(b, ADULT, still ? 0 : keys[n] ?? 0, world.field, world.tick); });
  if (!still) { const n = world.bears.flatMap((_, k) => (world.out[k] ? [] : [k])); makeRoom(n.map((k) => world.bears[k]!), n.map((k) => keys[k] ?? 0), world.field, world.tick); }
}

/** One tick of the real thing, in the order: ice, bears, fish and stamina, who is out, how it ends. */
export function step(s: Survival, keys: readonly number[]) {
  if (s.over) return;
  if (s.tick + 1 > 0) weather(s, s.tick + 1);
  advance(s, keys);
  const { tick, field } = s; if (tick <= 0) return;
  const now = tick / RATE;

  if (tick >= s.nextFish && now < TUNE.fish.until) {
    s.nextFish = tick + Math.round(between(s.random, 0.7, 1.3) * TUNE.fish.every * RATE);
    const good = field.floes.filter((f) => !f.crack && areaOf(f) > 12 && !s.fish.some((o) => o.on === f.id));
    if (s.fish.length < TUNE.fish.most && good.length) { const f = good[pick(s.random, good.length)]!, a = next(s.random) * Math.PI * 2; let r = f.r * f.scale * 0.55; while (r > 0.1 && depth(f, Math.sin(a) * r, Math.cos(a) * r).d < 1) r *= 0.8; s.fish.push({ id: s.fishId++, on: f.id, x: Math.round(Math.sin(a) * r * 100) / 100, z: Math.round(Math.cos(a) * r * 100) / 100 }); }
  }
  s.fish = s.fish.filter((fish) => {
    const f = floeOf(field, fish.on); if (!f || depth(f, fish.x, fish.z).d < 0) return false;
    const c = centre(field, f, tick); let who = -1, least = TUNE.fish.reach;
    // The nearest bear gets it; on the same distance the first one.
    s.bears.forEach((b, n) => { if (s.out[n] || b.mode !== 'ground') return; const d = Math.hypot(b.x - c.x - fish.x, b.z - c.z - fish.z); if (d < least) { least = d; who = n; } });
    if (who < 0) return true;
    const b = s.bears[who]!; b.stamina = Math.min(100, b.stamina + TUNE.fish.points); return false;
  });

  s.bears.forEach((b, n) => {
    if (s.out[n]) return;
    if (b.mode === 'air' && b.since === 0 && b.vy > 0) b.stamina = Math.max(Math.min(b.stamina, 5), b.stamina - TUNE.jump);
    if (b.mode === 'swim') b.stamina -= at(TUNE.drain, now) / RATE;
    else if (b.mode === 'ground') { const rest = at(TUNE.rest, now); b.stamina = Math.min(100, b.stamina + rest * (rest > 0 && floeOf(field, b.on)?.crack ? TUNE.uneasy : 1) / RATE); }
  });
  const alive = s.bears.flatMap((_, n) => (s.out[n] ? [] : [n])), gone = alive.filter((n) => s.bears[n]!.stamina <= 0);
  for (const n of gone) dismiss(s, n);
  const left = alive.filter((n) => !gone.includes(n));
  if (left.length <= 1 && s.bears.length > 1 || !left.length) { s.over = true; s.winners = left.length ? left : gone.length ? gone : latest(s); } // The last ones went together: a draw.
  else if (tick >= TUNE.cap * RATE) { s.over = true; s.winners = left; }
}
/** The bears that went last, for when everyone was taken out between two ticks. */
const latest = (s: Survival) => { const last = Math.max(...s.out); return s.out.flatMap((t, n) => (t === last ? [n] : [])); };
/** Takes a bear out for good. */
export function dismiss(s: Survival, n: number) { if (s.out[n]) return; const b = s.bears[n]!; s.out[n] = Math.max(1, s.tick); b.mode = 'out'; b.stamina = 0; b.since = 0; }

/** What happens to the ice: it melts a little all the time, and cracks where the schedule asks for it. */
function weather(s: Survival, tick: number) {
  const { field, random } = s, now = tick / RATE, warning = mix(TUNE.warning[0], TUNE.warning[1], Math.min(1, now / 240)), want = iceLeft(now + warning) * s.area; // What cracks now is gone when the warning is over.
  for (const f of field.floes) {
    // The last ice melts away under the bears instead of going all at once, so where they stand decides and not chance.
    if (f.crack && now > TUNE.melts) f.scale = Math.max(0.05, f.scale - 0.9 / (f.due - f.crack));
    else f.scale = Math.max(0.35, f.scale - (now > 12 ? 0.00045 : 0) / RATE * (f.area < 40 ? 2 : 1));
  }

  const due = field.floes.filter((f) => f.crack && tick >= f.due);
  if (due.length) {
    for (const f of due) {
      field.floes.splice(field.floes.indexOf(f), 1);
      if (areaOf(f) > TUNE.splits && now < TUNE.melts) for (const c of split(field, f, random, tick)) if (areaOf(c) > 6) field.floes.push(c);
    }
    field.rev++;
  }
  if (tick % 15) return;
  s.load.clear(); s.bears.forEach((b, n) => { if (!s.out[n] && b.on) s.load.set(b.on, (s.load.get(b.on) ?? 0) + 1); });
  // Ice that is about to break counts as gone, except for the halves it leaves.
  const later = (f: Floe) => (areaOf(f) > TUNE.splits ? areaOf(f) * 0.84 : 0), stays = field.floes.reduce((a, f) => a + (f.crack ? later(f) : areaOf(f)), 0);
  let excess = stays - want; const most = Math.max(2, Math.ceil(field.floes.length / 5)); let cracking = field.floes.filter((f) => f.crack).length;
  while (excess > 0 && cracking < most) {
    const sound = field.floes.filter((f) => !f.crack && (now > TUNE.fair || hasEscape(s, f, tick)));
    if (!sound.length) return;
    // The outer ice goes first, and ice that carries many bears a little sooner.
    const weights = sound.map((f) => (0.25 + (Math.hypot(f.x, f.z) / 43) ** 2) * (1 + 0.5 * Math.min(3, s.load.get(f.id) ?? 0)) * (f.area < 40 ? 1.5 : 1)), sum = weights.reduce((a, w) => a + w, 0);
    let at = next(random) * sum, n = 0; while (n < sound.length - 1 && (at -= weights[n]!) > 0) n++;
    const f = sound[n]!; f.crack = tick; f.due = tick + Math.round(warning * RATE);
    excess -= areaOf(f) - later(f); cracking++;
  }
}
/** Whether everyone on this ice has a sound piece within one leap, with room for the drift until it breaks. */
export function hasEscape(s: World, f: Floe, tick: number): boolean {
  const near = (o: Floe, a: Floe) => a !== o && nearby(s.field, o, a, tick, LEAP) && gap(s.field, o, a, tick).width < LEAP - 0.15;
  // The ice itself, and ice whose bears count on it.
  return s.bears.every((b, n) => { if (s.out[n] || !b.on) return true; const own = floeOf(s.field, b.on); if (!own || (own !== f && !own.crack)) return true; return s.field.floes.some((a) => a !== f && !a.crack && near(own, a)); });
}

/** Places, best first. Bears that went in the same tick share one. */
export function ranking(s: Survival): { bear: number; place: number; tick: number }[] {
  const until = (n: number) => (s.winners.includes(n) ? Infinity : s.out[n] || Infinity), order = s.bears.map((_, n) => n).sort((a, b) => (until(a) === until(b) ? a - b : until(b) - until(a)));
  return order.map((n) => ({ bear: n, place: 1 + order.filter((o) => until(o) > until(n)).length, tick: s.out[n]! }));
}

// Over the line. The seed stays with the server until the end, as it tells what the ice will do.
export interface Shapes { floes: PackedFloe[]; sway: number; spread: number; area: number }
export interface State { floes: number[]; bears: number[][]; fish: number[][]; out: number[] }
export const packTopology = (s: World): Shapes => ({ floes: packShapes(s.field), sway: s.field.sway, spread: s.field.spread, area: s.area });
export const packState = (s: World): State => ({ floes: packFloes(s.field), bears: s.bears.map(packWalker), fish: s.fish.map((f) => [f.id, f.on, f.x, f.z]), out: [...s.out] });
export const unpack = (tick: number, rev: number, t: Shapes, s: State): World => ({
  tick, field: { floes: unpackFloes(t.floes, s.floes), rev, nextId: 0, sway: t.sway, spread: t.spread }, bears: s.bears.map(unpackWalker), fish: s.fish.map(([id, on, x, z]) => ({ id: id!, on: on!, x: x!, z: z! })), out: [...s.out], area: t.area,
});
