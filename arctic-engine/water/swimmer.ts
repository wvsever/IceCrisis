/** What a swimming bear does to live water: a wave before its chest, a hollow behind, and churned water around it. From the games on foot. */
import { exp, length, max, sin, smoothstep, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Beside, Body, Touch } from './live-water.ts';

type Float = Node<'float'>;
const bell = (x: Float, wide: number) => { const q = x.div(wide); return exp(q.mul(q).negate()); };
/** Half the width and half the length of the water that a bear fills, in metres. */
const HALF = [0.5, 1.1] as const;
/** How far from it the water is worked, for `reach` of the live water. */
export const REACH = { middle: -0.4, along: 2.6, aside: 1.8 } as const;
/** `time`: seconds, for the paws that tread the water. */
export const paddling = (time: Float) => ({ ahead, side, much }: Beside): Touch => {
  const d = length(vec2(side.div(HALF[0]), ahead.div(HALF[1]))).toVar(), inside = smoothstep(1.15, 0.75, d).toVar();
  // The chest pushes a wave ahead, the back leaves a hollow. A bear that treads the water keeps it moving too.
  const bow = bell(d.sub(1.25), 0.3).mul(smoothstep(-0.3, 0.9, ahead)).mul(much).toVar(), hollow = bell(side, 0.4).mul(bell(ahead.add(1.7), 0.5)).mul(much).toVar(), tread = sin(time.mul(5.5)).mul(0.035);
  const churned = bell(d.sub(1.05), 0.2).mul(much.mul(0.5).add(0.12)), paddled = bell(side, 0.3).mul(bell(ahead.add(1.3), 0.4)).mul(much).toVar();
  return { height: inside.mul(tread.sub(0.05)).add(bow.mul(0.12)).sub(hollow.mul(0.07)), hold: max(inside, max(bow, hollow)).mul(0.4), foam: max(churned, paddled.mul(0.6)), air: max(inside.mul(0.35), paddled.mul(0.7)) };
};
/** A swimmer that is not in the water yet. */
export const swimmer = (): Body => ({ x: 0, z: 0, fx: 0, fz: 1, oldX: 1e5, oldZ: 0, much: 0, slip: 0, wet: true });
