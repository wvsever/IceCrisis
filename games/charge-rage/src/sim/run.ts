/** The rules of a run: ninety seconds, donuts, and chargers that only count when they go down in one. Pure, in steps of 1/60 s, in whole points. */
import { COAST, drive, newCar, PICKUP, speedOf, uprightOf, type Car, type Controls } from '../../../../arctic-engine/sim/car.ts';
import { strike, type Blow, type Fall } from '../../../../arctic-engine/sim/solid.ts';
import { newDrift, turned, type Drift } from './donut.ts';
import { startOf, type Body, type Yard } from './yard.ts';

/** Changes whenever the same keys would give another score. */ export const VERSION = 1;
export const RATE = 60, DT = 1 / RATE, COUNTDOWN = 3 * RATE, LONG = 90 * RATE;
export const POINTS = { /** For a full turn, times its quality. */ turn: 100, /** For a charger that went down in a donut. */ charger: 250, /** When all of them did. */ all: 500, /** Turns of one donut that count. */ most: 50 } as const;
/** A charger that is struck slower than this, in metres a second, only leans over. */ const TOUGH = 3.2;
const HELPLESS = 1.2 * RATE;
export interface Keys extends Controls { /** Back to the start. */ back: boolean }
export const IDLE: Keys = { ...COAST, back: false };
export type State = 'up' | 'leaning' | 'down';
export interface Run {
  readonly seed: number; /** Below zero before the start. */ tick: number; car: Car; drift: Drift; asked: boolean; lies: number;
  /** For each charger: what has become of it, whether that counted, and the step in which it was struck last. */ chargers: { state: State; counted: boolean; struck: number }[];
  /** Chargers that count once the donut that is going on has a full turn. */ pending: number[];
  score: number; /** Full turns, and the most in one donut. */ turns: number; best: number; /** Points of the best donut. */ bestPoints: number; /** Points of the donut that is going on. */ now: number; all: boolean;
  /** What the truck hit in the last step, and what there is to tell. */ blow: Blow<Body> | null; news: News[];
}
export type News = { readonly what: 'turn'; readonly points: number; readonly turns: number } | { readonly what: 'charger'; readonly n: number; readonly counted: boolean } | { readonly what: 'all' } | { readonly what: 'end'; readonly turns: number; readonly points: number } | { readonly what: 'back' };

const placed = (yard: Yard, seed: number) => { const [x, z, yaw] = startOf(seed); return newCar(PICKUP, yard.floor, x, z, yaw); };
export const newRun = (yard: Yard, seed: number): Run => ({ seed, tick: -COUNTDOWN, car: placed(yard, seed), drift: newDrift(), asked: false, lies: 0, chargers: yard.chargers.map(() => ({ state: 'up', counted: false, struck: -1e6 })), pending: [], score: 0, turns: 0, best: 0, bestPoints: 0, now: 0, all: false, blow: null, news: [] });
export const over = (r: Run) => r.tick >= LONG;
/** Ticks that are left. */ export const left = (r: Run) => LONG - Math.max(0, Math.min(LONG, r.tick));
/** A charger gives way: it costs a little speed and breaks hardly anything. */
const falls = (b: Body): Fall | undefined => (b.kind === 'charger' ? [0.05, 0.08] : undefined);

/** One step. After the end the truck brakes by itself and nothing counts. */
export function step(yard: Yard, r: Run, keys: Keys) {
  r.news.length = 0; r.blow = null; if (r.tick < LONG + 1e6) r.tick++;
  if (r.tick <= 0) { r.car.rpm += ((keys.gas ? 3800 : PICKUP.idle) - r.car.rpm) * 0.1; return; }
  const done = r.tick > LONG, back = keys.back && !r.asked && !done; r.asked = keys.back; const { car, chargers } = r;
  drive(PICKUP, car, done ? { ...COAST, brake: speedOf(car) > 1 ? 0.5 : 0, hand: speedOf(car) <= 1, wheel: 0 } : keys, yard.floor, yard.surface, DT);
  // What lies flat is no longer there, and what leans can be struck again once the truck has let go of it.
  const gone = yard.chargers.filter((_, n) => chargers[n]!.state === 'down' || r.tick - chargers[n]!.struck < 40).map((b) => b.id), had = gone.length;
  const blow = (r.blow = strike(yard.solid, PICKUP, car, gone, falls)), wall = !!blow && blow.body.kind !== 'charger';
  for (const id of gone.slice(had)) {
    const n = yard.chargers.findIndex((b) => b.id === id), c = chargers[n]!, hard = blow?.body.id === id ? blow.fast : speedOf(car); c.struck = r.tick; if (c.state === 'up' && hard < TOUGH) { c.state = 'leaning'; continue; }
    c.state = 'down'; const round = r.drift.way !== 0 && !done, now = round && r.drift.turns > 0; if (round && !now) r.pending.push(n); if (now) counts(r, n); else r.news.push({ what: 'charger', n, counted: false });
  }
  if (done) { r.drift = newDrift(); r.pending.length = 0; return; }
  const before = r.drift.turns, was = turned(r.drift, car, wall, DT);
  if (was === 'turn') { const points = r.drift.turns <= POINTS.most ? Math.floor((POINTS.turn * r.drift.quality.at(-1)!) / 100) : 0; r.turns++; r.score += points; r.now += points; r.news.push({ what: 'turn', points, turns: r.drift.turns }); for (const n of r.pending) counts(r, n); r.pending.length = 0; }
  if (r.drift.turns > r.best || (r.drift.turns === r.best && r.now > r.bestPoints)) { r.best = r.drift.turns; r.bestPoints = r.now; }
  if (was === 'end') { if (before) r.news.push({ what: 'end', turns: before, points: r.now }); r.now = 0; r.pending.length = 0; }
  r.lies = uprightOf(car) < 0.45 && speedOf(car) < 1.5 ? r.lies + 1 : 0;
  if (back || r.lies > HELPLESS) { r.car = placed(yard, r.seed); r.drift = newDrift(); r.now = 0; r.pending.length = 0; r.lies = 0; r.news.push({ what: 'back' }); }
}
function counts(r: Run, n: number) {
  const c = r.chargers[n]!; if (c.counted) return; c.counted = true; r.score += POINTS.charger; r.now += POINTS.charger; r.news.push({ what: 'charger', n, counted: true });
  if (!r.all && r.chargers.every((o) => o.counted)) { r.all = true; r.score += POINTS.all; r.now += POINTS.all; r.news.push({ what: 'all' }); }
}
