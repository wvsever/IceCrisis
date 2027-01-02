import { MathUtils } from 'three';
import { TOP } from '../sim/floes.ts';
import { edgeAhead, type Walker } from '../sim/walker.ts';

const { clamp, lerp, smoothstep } = MathUtils;
/**
 * The movement `climb` holds the ice with its paws only if the bear goes over the edge the way it was made for, in metres for a bear of size 1:
 * it starts `before` the edge and `under` the top of the ice, and ends `inside` the edge. climb_path in 3d-factory/producer/bear_motion.py is the same.
 */
const MADE = { before: 0.45, under: 0.725, inside: 0.5 };
/** The part of the climb in which the bear comes up out of the water, and the parts of the movement at which that starts and ends: there its fore paws lie on the ice. */
const RISE = 0.22, REACHES = 0.1, HOLDS = 0.25;

/** Where to draw a bear that climbs, `ahead` of where the rules have it and at the height `y`, and how much of the movement is done. `ticks` is how long it has climbed, of `climbs`. */
export function climbing(w: Pick<Walker, 'cx' | 'cz'>, y: number, ticks: number, climbs: number, size: number) {
  const done = clamp(ticks / climbs, 0, 1), part = done < RISE ? lerp(REACHES, HOLDS, done / RISE) : lerp(HOLDS, 1, (done - RISE) / (1 - RISE)), up = smoothstep(done, 0, RISE);
  const ahead = edgeAhead(w, climbs) + size * (-MADE.before + (MADE.before + MADE.inside) * smoothstep(part, 0.3, 1)) - Math.hypot(w.cx, w.cz) * done * climbs;
  return { part, ahead: ahead * up, y: lerp(y, TOP - size * MADE.under * (1 - smoothstep(part, 0, 0.7)), up) };
}
