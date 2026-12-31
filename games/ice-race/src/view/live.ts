/** The live water of the engine for the boats: which water is open, and what a boat does to it. Where there is none, boats draw a ribbon of foam (see boat.ts). */
import type { Node, WebGPURenderer } from 'three/webgpu';
import { abs, clamp, exp, float, max, min, smoothstep, sqrt, texture, vec2 } from 'three/tsl';
import { canLive, LiveWater, type Beside, type Body } from '../../../../arctic-engine/water/live-water.ts';
import type { Shore } from './water.ts';

export type Live = LiveWater; export type Hull = Body;
type Float = Node<'float'>;
/** Turns it off, to measure what it costs. */
export const LIVE = { on: true };
/** Metres per second that waves run. Boats are much faster, so their waves trail in a V. */
const RUN = 4.2;

const bell = (x: Float, wide: number) => { const q = x.div(wide); return exp(q.mul(q).negate()); };
function boat({ ahead: w, side, much: fast, slip }: Beside) {
  const out = abs(side).toVar(), nose = clamp(w.sub(0.1).div(2.55), 0, 1), half = sqrt(nose.mul(nose).oneMinus()).mul(0.96).toVar(), along = smoothstep(-2.6, -2.2, w).mul(smoothstep(2.7, 2.4, w)).toVar();
  const inside = smoothstep(half.add(0.12), half.sub(0.12), out).mul(along).toVar();
  // Turned aside, it ploughs up the water on the outer side.
  const push = clamp(slip.mul(side.sign()).mul(0.11).add(1), 0.25, 2).toVar();
  const bow = bell(out.sub(half).sub(0.3), 0.3).mul(smoothstep(-1.6, 1.2, w)).mul(smoothstep(3, 2.3, w)).mul(push).toVar();
  const hollow = bell(side, 0.75).mul(bell(w.add(3.4), 0.8)), heap = bell(side, 0.6).mul(bell(w.add(5.2), 1));
  // White water: behind the propeller, off the bow and along the sides.
  const wash = bell(side, 0.42).mul(smoothstep(-3.7, -3, w)).mul(smoothstep(-2, -2.5, w)), flank = bell(out.sub(half).sub(0.16), 0.17).mul(smoothstep(-2.7, -2.3, w)).mul(smoothstep(2.5, 1.7, w)).mul(push);
  return {
    height: inside.mul(-0.16).add(bow.mul(fast).mul(0.36)).sub(hollow.mul(fast).mul(0.25)).add(heap.mul(fast).mul(0.24)), hold: max(inside, max(bow, max(hollow, heap)).mul(fast)).mul(0.55),
    foam: wash.mul(1.25).add(flank.mul(0.95)).mul(smoothstep(0.08, 0.5, fast)), air: bell(side, 0.75).mul(bell(w.add(3), 0.7)).mul(smoothstep(0.1, 0.6, fast)),
  };
}

const mapNode = (shore: Shore) => texture(shore.map);
let made: { renderer: WebGPURenderer; live: Live; map: ReturnType<typeof mapNode> } | null = null;
/** The one for this renderer, or null where it cannot be. All courses share it, as only one is seen at a time. */
export function liveWater(renderer: WebGPURenderer, shore: Shore): Live | null {
  if (!LIVE.on || !canLive(renderer)) return null;
  if (made?.renderer !== renderer) {
    made?.live.dispose(); const map = mapNode(shore);
    made = { renderer, map, live: new LiveWater({
      size: 512, cell: 0.2, run: RUN, bodies: 8, touch: boat, reach: { middle: -1.5, along: 6, aside: 3.5 }, lead: 10, shaped: [22, 29],
      open: (p) => { const d = map.sample(p.sub(vec2(shore.x, shore.z)).div(vec2(shore.w, shore.h))).level(float(0)); return smoothstep(0.02, 0.3, min(d.x.mul(shore.far), d.z.mul(shore.line).sub(0.04))) as Float; },
    }) };
  }
  return made.live;
}
/** For those who only have something to say to it. */
export const live = () => made?.live ?? null;
/** Goes on to the present, in the water of this course. */
export function runLive(renderer: WebGPURenderer, shore: Shore) { if (!made) return; if (made.map.value !== shore.map) { made.map.value = shore.map; made.live.still(); } made.live.run(renderer); }
