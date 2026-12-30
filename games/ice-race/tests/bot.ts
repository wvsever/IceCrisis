import { encode, type Boat } from '../src/sim/race.ts';
import { bank, OBSTACLES, pointAt, wrap } from '../src/sim/track.ts';

/** A simple driver: aims for a point ahead on its own line, lifts for sharp bends and picks a side around ice. */
export function bot(b: Boat, line = 0) {
  const speed = Math.hypot(b.vx, b.vz), reach = 7 + speed * 0.5, s = b.progress + reach;
  const clear = (v: number) => Math.max(3 - bank(s, -1).edge, Math.min(bank(s, 1).edge - 3, v));
  let side = clear(line), first = 14 + speed;
  for (const o of OBSTACLES) {
    const ahead = wrap(o.s - b.progress), room = o.radius + 2.4;
    if (ahead > first || Math.abs(o.side - clear(line)) > room) continue;
    first = ahead;
    const ways = [o.side - room, o.side + room].filter((w) => Math.abs(w) < bank(o.s, Math.sign(w) || 1).edge - 2.2);
    side = clear(ways.sort((p, q) => Math.abs(p - b.side) - Math.abs(q - b.side))[0] ?? line);
  }
  const aim = pointAt(s, side);
  const want = Math.atan2(aim.x - b.x, aim.z - b.z), off = Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw));
  return encode(Math.abs(off) > 0.55 && speed > 16 ? 0 : 1, off > 0.05 ? -1 : off < -0.05 ? 1 : 0);
}
