/** Somebody with a keyboard: keys that are down or up, and eyes and hands that are a fifth of a second late. Drives from charger to charger and makes a donut at each. */
import { turn } from '../../../arctic-engine/core/angles.ts';
import { speedOf } from '../../../arctic-engine/sim/car.ts';
import { keyWheel } from '../src/keys.ts';
import { pack, unpack } from '../src/sim/replay.ts';
import { DT, IDLE, newRun, over, step, type Keys, type Run } from '../src/sim/run.ts';
import type { Yard } from '../src/sim/yard.ts';

export interface Habits { /** Seconds from seeing to pressing. */ late: number; /** Shortest time in which a key changes. */ hand: number; /** Full turns on one spot before they give up on its charger. */ patient: number; /** How far they misjudge where to begin, in metres. */ wrong: number; seed: number }
/** `key`: -1 for the left key, 1 for the right one. */ export interface Held { key: number; gas: number; brake: number }
/** Gives what they hold, each time it is asked. The browser check presses real keys with it. */
export function person(yard: Yard, { late, hand, patient, wrong, seed }: Habits): (r: Run) => Held {
  let random = seed; const chance = () => (random = (random * 16807) % 2147483647) / 2147483647, seen: { tick: number; x: number; z: number; goes: number; yaw: number; v: number; wy: number }[] = [];
  let key = 0, since = -99, target = -1, way = 0, turns0 = 0, off = 0, began = 0, slow = -1, back = -1;
  return (r) => {
    const c = r.car, v = speedOf(c); seen.push({ tick: r.tick, x: c.x, z: c.z, goes: v > 1.5 ? Math.atan2(c.vx, c.vz) : c.yaw, yaw: c.yaw, v, wy: c.wy }); while (seen.length > 1 && seen[1]!.tick <= r.tick - late / DT) seen.shift(); const o = seen[0]!;
    // The nearest one that still counts.
    if (target < 0 || r.chargers[target]!.state === 'down' || r.chargers[target]!.counted) { let least = Infinity, next = -1; yard.chargers.forEach((b, n) => { const s = r.chargers[n]!; if (s.state === 'down' || s.counted) return; const d = Math.hypot(b.x - o.x, b.z - o.z); if (d < least) { least = d; next = n; } }); if (next !== target) { target = next; off = (chance() - 0.5) * 2 * wrong; } }
    const b = target < 0 ? { x: 0, z: -3 } : yard.chargers[target]!, far = Math.hypot(b.x - o.x, b.z - o.z), to = Math.atan2(b.x - o.x, b.z - o.z), aim = turn(to - o.goes); let want = key, gas = 1, brake = 0;
    if (way) {
      // Round and round, until the spot has given what there was and the way out points to the next one.
      const done = r.turns - turns0; want = -way; if (far > 7 && ((done >= 1 && Math.abs(turn(aim - way * Math.abs(o.wy) * (late + 0.1))) < 0.3) || (done >= patient && Math.abs(aim) < 0.5))) way = 0; if (r.tick - began > 540) way = 0; if (!way) { want = 0; turns0 = r.turns; }
    } else {
      // Towards it, and beside it into the donut, to the side where there is room.
      const like = aim - o.wy * 0.2; want = Math.abs(like) < 0.16 ? 0 : like > 0 ? -1 : 1; if (Math.abs(aim) > 0.9 && o.v > 9) gas = 0;
      if (far < 7 + off && Math.abs(aim) < 0.7) { const middle = (side: number) => Math.hypot(o.x + side * Math.cos(o.goes) * 4.2, o.z - side * Math.sin(o.goes) * 4.2 + 3); way = middle(1) < middle(-1) ? 1 : -1; turns0 = r.turns; began = r.tick; want = -way; }
    }
    // With the nose in the snow: back for a second and a bit, and the nose comes round to where it wants to go.
    if (v >= 1.6 || r.tick < 60) slow = -1; else if (slow < 0) slow = r.tick; if (slow >= 0 && r.tick - slow > 25) { back = r.tick + 75; slow = -1; } if (r.tick < back) { gas = 0; brake = 1; want = turn(to - o.yaw) > 0 ? 1 : -1; way = 0; }
    if (r.tick - since >= hand / DT && want !== key) { key = want; since = r.tick; } return { key, gas, brake };
  };
}
/** A whole run without a browser. `walls`: blows that are felt. */
export function plays(yard: Yard, habits: Habits, day = 1, watch: (r: Run, keys: Keys) => void = () => {}): { run: Run; walls: number } {
  const run = newRun(yard, day), wheel = keyWheel(), who = person(yard, habits); let walls = 0;
  while (!over(run)) { const { key, gas, brake } = who(run), keys = unpack(pack({ ...IDLE, gas, brake, wheel: wheel.step(key, DT) })); step(yard, run, keys); if (run.blow && run.blow.body.kind !== 'charger' && run.blow.hard > 1) walls++; watch(run, keys); }
  return { run, walls };
}
