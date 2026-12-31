import { encode, isFlying, type Boat } from './race.ts';
import { RAMP, type Course } from './track.ts';

/**
 * A simple driver, for computer opponents, for boats that have finished, and for the tests: aims for a point ahead on its own line
 * (metres to the right of the middle), lifts for sharp bends and picks a side around ice. It jumps from ramps on its way and uses a fish at once.
 * `tick` is the time in the race, for what moves on the course; it looks at where that will be a second later.
 * With `drift` it takes sharp bends sideways, which is quicker.
 */
export function autopilot(course: Course, b: Boat, line = 0, drift = false, tick = 0) {
  const { bank, movingAt, OBSTACLES, pointAt, RAMPS, wrap } = course;
  const speed = Math.hypot(b.vx, b.vz), reach = 7 + speed * 0.5, s = b.progress + reach;
  const clear = (v: number) => Math.max(3 - bank(s, -1).edge, Math.min(bank(s, 1).edge - 3, v));
  let side = clear(line), first = 14 + speed;
  for (const o of [...OBSTACLES, ...movingAt(tick + 60)]) {
    if (o.quiet) continue;
    const ahead = Math.max(0, wrap(o.s + o.deep - b.progress) - 2 * o.deep), room = o.wide + 2.4, way = Math.sign(o.side);
    // Between a jetty and its bank there is no way.
    // One sees something wide from farther away, and it takes longer to get around it.
    if (ahead > first + (o.wide > 5 && course.MOVERS.length ? o.wide * 2 : 0) || (o.shut ? way * (clear(line) - o.side) < -room : Math.abs(o.side - clear(line)) > room)) continue;
    first = Math.min(first, ahead);
    const ways = (o.shut ? [o.side - way * room] : [o.side - room, o.side + room]).filter((w) => Math.abs(w) < bank(o.s, Math.sign(w) || 1).edge - 2.2);
    side = clear(ways.sort((p, q) => Math.abs(p - b.side) - Math.abs(q - b.side))[0] ?? line);
  }
  for (const r of RAMPS) { const ahead = wrap(r.s - b.progress); if (ahead < first && Math.abs(r.side - clear(line)) < RAMP.wide + 2) { first = ahead; side = r.side; } }
  const aim = pointAt(s, side);
  const want = Math.atan2(aim.x - b.x, aim.z - b.z), off = Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw));
  return encode(Math.abs(off) > (drift ? 0.9 : 0.55) && speed > 16 ? 0 : 1, off > 0.05 ? -1 : off < -0.05 ? 1 : 0, drift && Math.abs(off) > 0.3, b.fish > 0 && b.boost <= 0 && !isFlying(course, b));
}
