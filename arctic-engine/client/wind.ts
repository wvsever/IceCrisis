/** The wind that everything in the air shares: snow, drift, spray, and whatever else wants to lean with it. */
import { Vector2 } from 'three';
import { Fn, sin, uniform } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { seaTime } from './swell.ts';

type F = Node<'float'>;
/** Where it blows to (x and z, length 1), its speed in m/s, and how many metres of air have gone by. */
export const windWay = uniform(new Vector2(0.93, 0.36).normalize()), windSpeed = uniform(3), windGone = uniform(0);
/** The metres are added up, because speed times time would throw all the snow about whenever the speed changes. After a jump in time, or while it stands still, they are worked out afresh, so a moment always gives the same picture. */
let last = -1;
export function blow(seconds: number, storm: number) {
  const passed = seconds - last; last = seconds; windSpeed.value = 1.8 + storm * 12.5;
  windGone.value = passed > 0 && passed < 0.6 ? windGone.value + windSpeed.value * passed : windSpeed.value * seconds;
}
/** Metres along the wind and across it. */
export const along = (x: F, z: F) => x.mul(windWay.x).add(z.mul(windWay.y)) as unknown as F, across = (x: F, z: F) => z.mul(windWay.x).sub(x.mul(windWay.y)) as unknown as F;
/** Gusts from 0 to 1: long sheets of wind that cross the ice, some 40 to 90 metres apart, and swell and fall over seconds. */
export const gust = Fn(([s, c]: [F, F]) => {
  const p = s.sub(windGone.mul(0.7)).toVar(), bend = sin(c.mul(0.045).add(seaTime.mul(0.11))).mul(1.9).toVar();
  return sin(p.mul(0.071).add(bend)).mul(0.34).add(sin(p.mul(0.153).sub(c.mul(0.06)).add(1.3)).mul(0.22)).add(sin(seaTime.mul(0.47).add(c.mul(0.02))).mul(0.12)).add(0.5).clamp(0, 1);
});
