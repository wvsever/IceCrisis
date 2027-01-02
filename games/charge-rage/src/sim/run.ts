/** The rules of a run: ninety seconds, donuts, and chargers that only count when they go down in one. Pure, in steps of 1/60 s, in whole points. */
import { COAST, drive, newCar, PICKUP, speedOf, uprightOf, type Car, type Controls } from '../../../../arctic-engine/sim/car.ts';
import { strike, type Blow, type Fall } from '../../../../arctic-engine/sim/solid.ts';
import { newDrift, turned, type Drift } from './donut.ts';
import { hand } from './hand.ts';
import { onDrive, startOf, type Body, type Yard } from './yard.ts';

/** Changes whenever the same keys would give another score. */ export const VERSION = 4;
export const RATE = 60, DT = 1 / RATE, COUNTDOWN = 3 * RATE, LONG = 90 * RATE;
export const POINTS = { /** For a full turn, times its quality. */ turn: 100, /** For a charger that went down in a donut. */ charger: 250, /** When all of them did. Then they are repaired and it begins again. */ all: 500 } as const;
/** What each next turn on the same spot is still worth: the snow there is worn. */ const WORN = [1, 1, 0.6, 0.3, 0.1] as const;
/** Donuts on a row of places, and the chargers in them, multiply all points. `near`: metres between two places; `creep`: the yard falls, so a donut that is only held slides down it a little with each turn, and its place goes along by so many metres; `hold`: steps without a donut before it is over. */
export const CHAIN = { most: 5, near: 7, creep: 1, hold: 5 * RATE } as const;
/** Steps until a charger that fell for nothing stands again, and all of them after the last one. */ const REPAIR = { one: 6 * RATE, all: 1.5 * RATE } as const;
/** A charger that is struck slower than this, in metres a second, only leans over. */ const TOUGH = 3.2;
/** Blows from a wall or a bank, in metres a second, that end a donut, and the chain. Less is a scratch. */ const HARD = { donut: 1.8, chain: 3 } as const;
/** Steps in which a donut may still begin after its charger fell: who swings into one has hit it just before the tail is out. */ const EARLY = 1.5 * RATE;
/** Steps until somebody who lies on his side, or pushes in vain or ploughs through the deep snow outside, is put back. */ const HELPLESS = { lies: 1.2 * RATE, stuck: 2.5 * RATE } as const;
/** Slower than this, in metres a second, the truck is parked when nobody asks for anything: the yard falls, and it would roll to the far end. */ const PARKED = 0.4;
export interface Keys extends Controls { /** Back to the start. */ back: boolean }
export const IDLE: Keys = { ...COAST, back: false };
export type State = 'up' | 'leaning' | 'down';
export interface Run {
  readonly seed: number; /** Below zero before the start. */ tick: number; car: Car; drift: Drift; asked: boolean; lies: number; stuck: number;
  /** For each charger: what has become of it, whether that counted, and the step in which it was struck last. */ chargers: { state: State; counted: boolean; struck: number; fell: number }[];
  /** Points are multiplied by this. */ chain: number; /** Steps that the chain still holds. */ holds: number; bestChain: number; /** The middle of the last donut with a full turn, and the full turns there. */ spot: { x: number; z: number; turns: number } | null;
  /** Chargers that count once the donut that is going on has a full turn. */ pending: number[];
  score: number; /** Full turns, and the most in one donut. */ turns: number; best: number; /** Points of the best donut. */ bestPoints: number; /** Points of the donut that is going on. */ now: number; /** How often all chargers went down in donuts, how many did in all, and the step in which they stand again, or 0. */ sets: number; felled: number; repair: number;
  /** What the truck hit in the last step, and what there is to tell. */ blow: Blow<Body> | null; news: News[];
}
export type News = { readonly what: 'turn'; readonly points: number; readonly turns: number; /** What the spot was still worth, 0 to 1. */ readonly fresh: number } | { readonly what: 'chain'; readonly times: number } | { readonly what: 'up'; readonly n: number } | { readonly what: 'charger'; readonly n: number; readonly counted: boolean } | { readonly what: 'all' } | { readonly what: 'end'; readonly turns: number; readonly points: number } | { readonly what: 'back' };

const placed = (yard: Yard, seed: number) => { const [x, z, yaw] = startOf(seed); return newCar(PICKUP, yard.floor, x, z, yaw); };
export const newRun = (yard: Yard, seed: number): Run => ({ seed, tick: -COUNTDOWN, car: placed(yard, seed), drift: newDrift(), asked: false, lies: 0, stuck: 0, chargers: yard.chargers.map(() => ({ state: 'up', counted: false, struck: -1e6, fell: 0 })), chain: 1, holds: 0, bestChain: 1, spot: null, pending: [], score: 0, turns: 0, best: 0, bestPoints: 0, now: 0, sets: 0, felled: 0, repair: 0, blow: null, news: [] });
export const over = (r: Run) => r.tick >= LONG;
/** Ticks that are left. */ export const left = (r: Run) => LONG - Math.max(0, Math.min(LONG, r.tick));
/** A charger gives way: it costs a little speed and breaks hardly anything. */
const falls = (b: Body): Fall | undefined => (b.kind === 'charger' ? [0.05, 0.08] : undefined);

/** One step. After the end the truck brakes by itself and nothing counts. */
export function step(yard: Yard, r: Run, keys: Keys) {
  r.news.length = 0; r.blow = null; if (r.tick < LONG + 1e6) r.tick++;
  if (r.tick <= 0) { r.car.rpm += ((keys.gas ? 3800 : PICKUP.idle) - r.car.rpm) * 0.1; return; }
  const done = r.tick > LONG, back = keys.back && !r.asked && !done; r.asked = keys.back; const { car, chargers } = r, { x: stoodX, z: stoodZ } = car;
  drive(PICKUP, car, done ? { ...COAST, brake: speedOf(car) > 1 ? 0.5 : 0, hand: speedOf(car) <= 1, wheel: 0 } : keys, yard.floor, yard.surface, DT); if (!done) hand(car, keys, DT);
  if ((done || !(keys.gas || keys.brake)) && speedOf(car) < PARKED && uprightOf(car) > 0.9) { car.x = stoodX; car.z = stoodZ; car.vx = car.vz = 0; }
  // What lies flat is no longer there, and what leans can be struck again once the truck has let go of it.
  const gone = yard.chargers.filter((_, n) => chargers[n]!.state === 'down' || r.tick - chargers[n]!.struck < 40).map((b) => b.id), had = gone.length;
  const blow = (r.blow = strike(yard.solid, PICKUP, car, gone, falls)), solid = blow && blow.body.kind !== 'charger' ? blow.hard : 0, wall = solid > HARD.donut;
  // Snow and hedges throw it back a little, so that nobody is stuck with the nose in them. Nothing that it hits makes the truck weaker.
  if (blow && solid > HARD.donut) { const dx = car.x - blow.x, dz = car.z - blow.z, far = Math.hypot(dx, dz) || 1, off = (car.vx * dx + car.vz * dz) / far, lacks = Math.min(4.5, 1.2 + solid * 0.35) - off; if (lacks > 0) { car.vx += (dx / far) * lacks; car.vz += (dz / far) * lacks; } }
  car.harm.engine = car.harm.bent = 0;
  for (const id of gone.slice(had)) {
    const n = yard.chargers.findIndex((b) => b.id === id), c = chargers[n]!, hard = blow?.body.id === id ? blow.fast : speedOf(car); c.struck = r.tick; if (c.state === 'up' && hard < TOUGH) { c.state = 'leaning'; continue; }
    c.state = 'down'; c.fell = r.tick; if (done) continue; if (r.drift.turns > 0) counts(r, n); else r.pending.push(n);
  }
  if (done) { r.drift = newDrift(); r.pending.length = 0; return; }
  const before = r.drift.turns, [x0, z0, x1, z1] = r.drift.box, was = turned(r.drift, car, wall, DT);
  if (was === 'turn') {
    // The same spot, also when the donut was let go and begun again there, is worth less each time. Another one is worth more.
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, { spot } = r, moved = !spot || Math.hypot(x - spot.x, z - spot.z) > CHAIN.near; if (moved) { if (spot) longer(r); r.spot = { x, z, turns: 1 }; } else { const far = Math.hypot(x - spot.x, z - spot.z), by = Math.min(1, CHAIN.creep / (far || 1)); spot.x += (x - spot.x) * by; spot.z += (z - spot.z) * by; spot.turns++; }
    const fresh = WORN[Math.min(WORN.length, r.spot!.turns) - 1]!, points = Math.floor((POINTS.turn * r.drift.quality.at(-1)! * fresh * r.chain) / 100);
    r.turns++; r.score += points; r.now += points; r.news.push({ what: 'turn', points, turns: r.drift.turns, fresh }); for (const n of r.pending) counts(r, n); r.pending.length = 0;
  }
  if (r.drift.turns > r.best || (r.drift.turns === r.best && r.now > r.bestPoints)) { r.best = r.drift.turns; r.bestPoints = r.now; }
  r.holds = solid > HARD.chain ? 0 : r.drift.way && r.drift.angle > 0.8 ? CHAIN.hold : Math.max(0, r.holds - 1); if (!r.holds && r.chain > 1) { r.chain = 1; r.spot = null; r.news.push({ what: 'chain', times: 1 }); }
  // One that fell counts with the first full turn of the donut it began, and for nothing when there is none.
  const lost = (n: number) => was === 'end' || (!r.drift.way && r.tick - r.chargers[n]!.fell > EARLY); for (const n of r.pending) if (lost(n)) r.news.push({ what: 'charger', n, counted: false }); r.pending = r.pending.filter((n) => !lost(n));
  repaired(yard, r);
  if (was === 'end') { if (before) r.news.push({ what: 'end', turns: before, points: r.now }); r.now = 0; }
  r.lies = uprightOf(car) < 0.45 && speedOf(car) < 1.5 ? r.lies + 1 : 0;
  const out = yard.beyond(car.x, car.z) > 1 && !onDrive(car.x, car.z, 0.5); r.stuck = (keys.gas || keys.brake) && speedOf(car) < (out ? 4.5 : 1) ? r.stuck + 1 : Math.max(0, r.stuck - 2);
  if (back || r.lies > HELPLESS.lies || r.stuck > HELPLESS.stuck) { r.car = placed(yard, r.seed); r.drift = newDrift(); r.now = 0; r.pending.length = 0; r.lies = r.stuck = 0; r.holds = 0; r.chain = 1; r.spot = null; r.news.push({ what: 'back' }); }
}
function longer(r: Run) { if (r.chain >= CHAIN.most) return; r.chain++; r.bestChain = Math.max(r.bestChain, r.chain); r.news.push({ what: 'chain', times: r.chain }); }
function counts(r: Run, n: number) {
  const c = r.chargers[n]!, give = (points: number) => { r.score += points; r.now += points; }; if (c.counted) return; c.counted = true; r.felled++; give(POINTS.charger * r.chain); r.news.push({ what: 'charger', n, counted: true }); longer(r); r.holds = CHAIN.hold;
  if (r.chargers.every((o) => o.counted)) { r.sets++; r.repair = r.tick + REPAIR.all; give(POINTS.all * r.chain); r.news.push({ what: 'all' }); }
}
/** Chargers that fell for nothing stand again after a while, and all of them after the last one. Never under the truck. */
function repaired(yard: Yard, r: Run) {
  const all = r.repair > 0 && r.tick >= r.repair; if (all) { r.repair = 0; for (const c of r.chargers) c.counted = false; }
  r.chargers.forEach((c, n) => {
    if (c.state === 'up' || c.counted || r.pending.includes(n) || (c.state === 'leaning' ? r.tick - c.struck : all ? 1e9 : r.tick - c.fell) < REPAIR.one) return;
    const b = yard.chargers[n]!; if (Math.hypot(b.x - r.car.x, b.z - r.car.z) < 4.5) return; c.state = 'up'; r.news.push({ what: 'up', n });
  });
}
