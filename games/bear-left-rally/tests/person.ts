/** Somebody with a keyboard: keys that are down or up, eyes and hands that are a fifth of a second late, and speeds that are guessed. Unlike the driver of the menu, which turns the wheel as finely as it likes. */
import { slideOf, speedOf } from '../../../arctic-engine/sim/car.ts';
import { turn } from '../../../arctic-engine/core/angles.ts';
import { keyWheel } from '../src/keys.ts';
import { clockOf, DT, IDLE, newRun, step, type Keys, type Run } from '../src/sim/rally.ts';
import { EDGE, type Stage } from '../src/sim/stage.ts';

export interface Person { /** Seconds from seeing to pressing. */ late: number; /** Share of the grip that they think they have: 0.5 is careful, 0.8 is daring. */ brave: number; /** How far they misjudge a bend, as a share. */ wrong: number; /** Shortest time in which a key changes, in seconds. */ hand: number; seed: number }
export interface Drive { time: number; finished: boolean; resets: number; /** Seconds off the road. */ off: number; hits: number; harm: number; /** Changes of the steering keys in a second. */ taps: number; /** Share of the time that a steering key is down. */ busy: number; where: number[] }
/** `wheel` stands for the keys of the game; `aid` changes them on the way to the car. */
export function persons(stage: Stage, { late, brave, wrong, hand, seed }: Person, { wheel = keyWheel(), seconds = 420, aid = (_: Run, k: Keys) => k } = {}): Drive {
  const r = newRun(stage), { road } = stage, out: Drive = { time: 0, finished: false, resets: 0, off: 0, hits: 0, harm: 0, taps: 0, busy: 0, where: [] }; let random = seed;
  const chance = () => (random = (random * 16807) % 2147483647) / 2147483647, guess = Array.from({ length: 200 }, () => 1 + (chance() - 0.5) * 2 * wrong), seen: { off: number; v: number; wy: number; slide: number; most: number }[] = []; let key = 0, since = 9, gas = 0, brake = 0, ticks = 0;
  while (r.finish === null && r.tick < seconds / DT) {
    const { car } = r, v = speedOf(car), aim = road.pointAt(r.s + 6 + v * 0.75); let most = 50;
    for (let d = 4; d < 90; d += 4) { const s = r.s + d, p = road.pointAt(s), g = stage.surface(p.x, p.z).grip * 9.81 * brave * guess[Math.floor(s / 40) % 200]!, safe = Math.sqrt(g / Math.max(Math.abs(road.bend(s)), 1 / 400)); most = Math.min(most, Math.sqrt(safe * safe + 2 * g * 0.6 * Math.max(0, d - 8))); }
    seen.push({ off: turn(Math.atan2(aim.x - car.x, aim.z - car.z) - car.yaw), v, wy: car.wy, slide: slideOf(car), most }); const o = seen[Math.max(0, seen.length - 1 - Math.round(late / DT))]!;
    // How much wheel they would like: enough to look at the road ahead in a moment, and against a slide. They feel the turn that is already there.
    const like = -(o.off * 2.1 - o.wy * 0.42) / Math.max(0.2, Math.min(0.9, 9 / Math.max(o.v, 6))) + o.slide * 1.2, want = Math.abs(like) < 0.22 ? 0 : Math.abs(like) > Math.abs(wheel.at) || Math.sign(like) !== Math.sign(wheel.at) ? Math.sign(like) : 0;
    since += DT; if (since >= hand && r.tick > 0) { if (want !== key) { key = want; since = 0; out.taps++; } const g = o.v < o.most ? 1 : 0, b = o.v > o.most + 2.5 ? 1 : 0; gas = g; brake = b; }
    if (r.tick > 0) { ticks++; if (key) out.busy++; }
    const harm = car.harm.body, resets = r.resets; step(stage, r, aid(r, { ...IDLE, gas, brake, wheel: wheel.step(key, DT) }));
    if (Math.abs(r.side) > EDGE) out.off += DT; if (r.car.harm.body > harm + 0.02) { out.hits++; } if (r.resets > resets) { out.where.push(Math.round(r.s)); key = 0; }
  }
  out.time = clockOf(r) * DT; out.finished = r.finish !== null; out.resets = r.resets; out.harm = r.car.harm.engine; out.taps /= ticks * DT; out.busy /= ticks; return out;
}
