import { encode, type Boat } from '../src/sim/race.ts';
import { FLOES, pointAt } from '../src/sim/track.ts';

/** A simple driver: aims for a point ahead on its own line, lifts for sharp bends and keeps clear of floes. */
export function bot(b: Boat, line = 0) {
  const speed = Math.hypot(b.vx, b.vz);
  let side = line;
  for (const f of FLOES) {
    const dx = f.x - b.x, dz = f.z - b.z, fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), ahead = dx * fx + dz * fz, right = dz * fx - dx * fz;
    if (ahead > 0 && ahead < 30 && Math.abs(right) < 5) side = b.side + (right > 0 ? -6 : 6);
  }
  const aim = pointAt(b.progress + 7 + speed * 0.5, Math.max(-9, Math.min(9, side)));
  const want = Math.atan2(aim.x - b.x, aim.z - b.z), off = Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw));
  return encode(Math.abs(off) > 0.55 && speed > 16 ? 0 : 1, off > 0.05 ? -1 : off < -0.05 ? 1 : 0);
}
