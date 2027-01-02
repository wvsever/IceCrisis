/** Somebody with a keyboard: keys that are down or up, eyes and hands that are a fifth of a second late, and speeds that are guessed. Unlike the driver of the menu, which turns the wheel as finely as it likes. */
import { slideOf, speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
import { turn } from '../../../arctic-engine/core/angles.ts';
import { keyWheel } from '../src/keys.ts';
import { clockOf, DT, IDLE, newRun, step, type Keys, type Run } from '../src/sim/rally.ts';
import { EDGE, type Stage } from '../src/sim/stage.ts';

export interface Person { /** Seconds from seeing to pressing. */ late: number; /** Share of the grip that they think they have: 0.5 is careful, 0.8 is daring. */ brave: number; /** How far they misjudge a bend, as a share. */ wrong: number; /** Shortest time in which a key changes, in seconds. */ hand: number; seed: number }
export interface Drive { time: number; finished: boolean; resets: number; /** Seconds off the road. */ off: number; hits: number; harm: number; /** Changes of the steering keys in a second. */ taps: number; /** Share of the time that a steering key is down. */ busy: number; where: number[] }
/** Their eyes and hands: shown where the car is, they say which keys they hold. The browser test `e2e/person.mjs` presses them for real. */
export class Hands {
  taps = 0; private key = 0; private since = 9; private gas = 0; private brake = 0; private readonly seen: { t: number; off: number; v: number; wy: number; slide: number; most: number }[] = []; private readonly guess: number[];
  private readonly stage: Stage; private readonly who: Person; private last = 0;
  constructor(stage: Stage, who: Person) { this.stage = stage; this.who = who; let random = who.seed; const chance = () => (random = (random * 16807) % 2147483647) / 2147483647; this.guess = Array.from({ length: 200 }, () => 1 + (chance() - 0.5) * 2 * who.wrong); }
  lets() { this.key = 0; }
  /** At `t` seconds the car is `s` along the road, and the wheel in the game stands at `turned`. */
  look(t: number, car: Car, along: number, turned: number): { steer: number; gas: number; brake: number } {
    const { stage, who } = this, { road } = stage, v = speedOf(car), aim = road.pointAt(along + 6 + v * 0.75); let most = 50;
    for (let d = 4; d < 90; d += 4) { const s = along + d, p = road.pointAt(s), g = stage.surface(p.x, p.z).grip * 9.81 * who.brave * this.guess[Math.floor(s / 40) % 200]!, safe = Math.sqrt(g / Math.max(Math.abs(road.bend(s)), 1 / 400)); most = Math.min(most, Math.sqrt(safe * safe + 2 * g * 0.6 * Math.max(0, d - 8))); }
    const { seen } = this; seen.push({ t, off: turn(Math.atan2(aim.x - car.x, aim.z - car.z) - car.yaw), v, wy: car.wy, slide: slideOf(car), most }); while (seen.length > 1 && seen[1]!.t <= t - who.late + 1e-6) seen.shift(); const o = seen[0]!;
    // How much wheel they would like: enough to look at the road ahead in a moment, and against a slide. They feel the turn that is already there.
    const like = -(o.off * 2.1 - o.wy * 0.42) / Math.max(0.2, Math.min(0.9, 9 / Math.max(o.v, 6))) + o.slide * 1.2, want = Math.abs(like) < 0.22 ? 0 : Math.abs(like) > Math.abs(turned) || Math.sign(like) !== Math.sign(turned) ? Math.sign(like) : 0;
    this.since += t - this.last; this.last = t;
    if (this.since >= who.hand) { if (want !== this.key) { this.key = want; this.since = 0; this.taps++; } this.gas = o.v < o.most ? 1 : 0; this.brake = o.v > o.most + 2.5 ? 1 : 0; }
    return { steer: this.key, gas: this.gas, brake: this.brake };
  }
}
/** A whole stage without a browser. `wheel` stands for the keys of the game; `aid` changes them on the way to the car. */
export function persons(stage: Stage, who: Person, { wheel = keyWheel(), seconds = 420, aid = (_: Run, k: Keys) => k } = {}): Drive {
  const r = newRun(stage), hands = new Hands(stage, who), out: Drive = { time: 0, finished: false, resets: 0, off: 0, hits: 0, harm: 0, taps: 0, busy: 0, where: [] }; let ticks = 0;
  while (r.finish === null && r.tick < seconds / DT) {
    const { car } = r, k = r.tick > 0 ? hands.look(r.tick * DT, car, r.s, wheel.at) : { steer: 0, gas: 0, brake: 0 }; if (r.tick > 0) { ticks++; if (k.steer) out.busy++; }
    const harm = car.harm.body, resets = r.resets; step(stage, r, aid(r, { ...IDLE, gas: k.gas, brake: k.brake, wheel: wheel.step(k.steer, DT) }));
    if (Math.abs(r.side) > EDGE) out.off += DT; if (r.car.harm.body > harm + 0.02) out.hits++; if (r.resets > resets) { out.where.push(Math.round(r.s)); hands.lets(); }
  }
  out.time = clockOf(r) * DT; out.finished = r.finish !== null; out.resets = r.resets; out.harm = r.car.harm.engine; out.taps = hands.taps / (ticks * DT); out.busy /= ticks; return out;
}
