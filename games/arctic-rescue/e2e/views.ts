/** The moments and places of the pictures that are compared. Computer bears play the match up to the moment. */
import { centre, floeOf } from '../../../arctic-engine/sim/floes.ts';
import { missionOf } from '../src/missions/mission.ts';
import { newCompanion, think } from '../src/sim/companions.ts';
import { known, newRescue, step, type Rescue } from '../src/sim/rescue.ts';

type Spot = [number, number, number];
export interface View { /** The Lost Cub when it is left out. */ mission?: string; seed: number; /** Seconds since the start. */ time: number; /** Where to look from and to, in metres from the thing that is looked at. */ eye: Spot; at: Spot; of: 'bear' | 'cub' | 'shore' | 'shelter' | 'hummock' | 'crack' | 'world' | 'edge' | 'rim'; storm?: number; now?: number; fov?: number }
export const VIEWS: Record<string, View> = {
  start: { seed: 33, time: 0, of: 'bear', eye: [0.4, 3.2, -7.2], at: [0, 1.2, 4] },
  shore: { seed: 33, time: 60, of: 'world', eye: [6, 4.2, 40], at: [-4, 2.5, 0] },
  play: { seed: 33, time: 24, of: 'bear', eye: [-1.5, 3.2, -7.2], at: [0, 1.2, 4] },
  sunward: { seed: 33, time: 24, of: 'bear', eye: [-5.6, 2.6, 5], at: [2, 0.8, -3] },
  floe: { seed: 33, time: 24, of: 'edge', eye: [1.2, 1.9, 3.6], at: [0, 0.1, -1.2] },
  crack: { seed: 33, time: 100, of: 'crack', eye: [0, 4.2, 10], at: [0, 0, 0] },
  shelter: { seed: 33, time: 100, of: 'shelter', eye: [5, 2.6, -9], at: [0, 1.4, 2] },
  hummock: { seed: 33, time: 100, of: 'hummock', eye: [2.9, 1.9, -4.1], at: [0, 1.3, 0] },
  shade: { seed: 33, time: 100, of: 'hummock', eye: [-3.2, 1.9, 3.8], at: [0, 1.3, 0] },
  brink: { seed: 33, time: 24, of: 'rim', eye: [1, 2.3, -6], at: [9, 0, 7] },
  cub: { seed: 33, time: 119, of: 'cub', eye: [2.6, 1.9, 4.4], at: [0, 0.6, 0] },
  cubnear: { seed: 33, time: 119, of: 'cub', eye: [1.5, 0.95, -1.1], at: [0, 0.35, 0], fov: 36 },
  cubwaits: { seed: 33, time: 40, of: 'cub', eye: [0.95, 0.75, -2.3], at: [0, 0.42, 0], fov: 30 },
  // The cub hops over the water, lands, falls in once and climbs out. It gallops after a guide who is well ahead.
  cubhops: { seed: 33, time: 67.4, of: 'cub', eye: [2.2, 0.9, 0.3], at: [0, 0.35, 0], fov: 40 },
  cublands: { seed: 33, time: 68.07, of: 'cub', eye: [2.2, 0.9, 0.3], at: [0, 0.35, 0], fov: 40 },
  cubswims: { seed: 33, time: 120.27, of: 'cub', eye: [2.2, 0.9, 0.3], at: [0, 0.35, 0], fov: 40 },
  cubclimbs: { seed: 33, time: 120.67, of: 'cub', eye: [2.2, 0.9, 0.3], at: [0, 0.35, 0], fov: 40 },
  cubover: { seed: 33, time: 120.95, of: 'cub', eye: [2.2, 0.9, 0.3], at: [0, 0.35, 0], fov: 40 },
  cubruns: { seed: 33, time: 71, of: 'cub', eye: [2.2, 0.9, 0.3], at: [0, 0.35, 0], fov: 40 },
  bearnear: { seed: 33, time: 24, of: 'bear', eye: [2.6, 1.3, 3.2], at: [0, 0.75, 0.3], fov: 36 },
  storm: { seed: 33, time: 185, of: 'bear', eye: [-1.5, 3.2, -7.2], at: [0, 1.2, 4] },
  storm35: { seed: 33, time: 185, storm: 0.35, of: 'bear', eye: [-1.5, 3.2, -7.2], at: [0, 1.2, 4] },
  storm70: { seed: 33, time: 185, storm: 0.7, of: 'bear', eye: [-5.6, 2.6, 5], at: [2, 0.8, -3] },
  storm100: { seed: 33, time: 185, storm: 1, of: 'bear', eye: [-1.5, 3.2, -7.2], at: [0, 1.2, 4] },
  // The place of `storm100` in calm air: the difference is what a storm costs.
  calm: { seed: 33, time: 185, storm: 0.1, of: 'bear', eye: [-1.5, 3.2, -7.2], at: [0, 1.2, 4] },
  stormsun: { seed: 33, time: 185, storm: 0.3, of: 'edge', eye: [-4, 2.4, 5], at: [1.5, 3, -2] },
  // The way home: from where the search ends, halfway, and just before the shore; then along the shore to both sides.
  home300: { seed: 33, time: 60, of: 'world', eye: [4, 3.2, 300], at: [2, 6, 0] },
  home: { seed: 33, time: 60, of: 'world', eye: [-8, 3.2, 150], at: [4, 9, 0] },
  homestorm: { seed: 33, time: 60, of: 'world', eye: [4, 3.2, 70], at: [6, 5, 0], storm: 1 },
  homecalm: { seed: 33, time: 60, of: 'world', eye: [4, 3.2, 70], at: [6, 5, 0], storm: 0.1 },
  station: { seed: 33, time: 60, of: 'world', eye: [4, 3.4, -20], at: [-10, 4.2, -56] },
  left: { seed: 33, time: 60, of: 'world', eye: [20, 3.4, -18], at: [-90, 6, -40] },
  right: { seed: 33, time: 60, of: 'world', eye: [-10, 3.4, -14], at: [80, 8, -110] },
  whiteout: { mission: 'whiteout', seed: 33, time: 40, of: 'bear', eye: [-1.5, 3.2, -7.2], at: [0, 1.2, 4] },
  twocubs: { mission: 'breaking-ice', seed: 33, time: 40, of: 'world', eye: [0, 3.4, -18], at: [0, 1, -4] },
  above: { seed: 33, time: 24, of: 'world', eye: [34, 26, -20], at: [0, 0, 60] },
};
const kept = new Map<string, Rescue>();
function match(mission: string, seed: number, time: number): Rescue {
  const key = `${mission}:${seed}:${time}`; let s = kept.get(key); if (s) return structuredClone(s);
  s = newRescue(missionOf(mission), seed, 2); const bots = [true, true], minds = bots.map(newCompanion);
  while (s.tick < time * 60 && !s.over) { const seen = known(s); step(s, bots.map((_, n) => think(minds[n]!, seen, n, bots))); }
  kept.set(key, s); return structuredClone(s);
}
export function world(v: View): { world: Rescue; eye: Spot; at: Spot } {
  const w = match(v.mission ?? '', v.seed, v.time); if (v.storm !== undefined) w.storm = v.storm; let from: Spot = [0, 0, 0], turn = 0; const { field } = w;
  if (v.of === 'bear') { const b = w.bears[0]!; from = [b.x, b.y, b.z]; turn = b.yaw; } else if (v.of === 'cub') { const { x, y, z } = w.cubs[0]!.body; from = [x, y, z]; }
  else if (v.of === 'shelter') { const c = centre(field, floeOf(field, w.shelters.at(-1)!.id)!, w.tick); from = [c.x, 0.5, c.z]; }
  else if (v.of === 'hummock') { const k = field.rocks!.at(-1)!; from = [k.x, 0.5, k.z]; }
  else if (v.of === 'rim') { const f = field.floes.filter((o) => !o.firm && o.z > 40).sort((a, b) => b.x - a.x)[0]!, c = centre(field, f, w.tick); from = [c.x, 0.5, c.z]; }
  else if (v.of === 'crack') { const f = field.floes.filter((o) => o.crack).sort((a, b) => a.crack - b.crack)[0]!, c = centre(field, f, w.tick); from = [c.x, 0.5, c.z]; }
  else if (v.of === 'edge') { const f = field.floes.filter((o) => !o.firm && o.z < 30).sort((a, b) => b.area - a.area)[0]!, c = centre(field, f, w.tick); let z = -Infinity, x = 0; for (let n = 0; n < f.shape.length; n += 2) if (f.shape[n + 1]! > z) { z = f.shape[n + 1]!; x = f.shape[n]!; } from = [c.x + x * 0.8, 0.5, c.z + z * 0.85]; }
  const c = Math.cos(turn), s = Math.sin(turn), put = ([x, y, z]: Spot): Spot => [from[0] + x * c + z * s, from[1] + y, from[2] - x * s + z * c]; return { world: w, eye: put(v.eye), at: put(v.at) };
}
