/** The waves of falling ice on the graphics card, the same as `swell` in the rules. */
import { Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { abs, cos, exp, float, Fn, If, length, Loop, max, min, mix, sin, smoothstep, sqrt, uniformArray, vec3 } from 'three/tsl';
import { LASTS, WAVE } from '../sim/calving.ts';

export const MOST = 6;
/** Place (x and z), seconds since the impact and height of up to six falls. No fall is there while the seconds are below zero. */
export const FALLS = Array.from({ length: MOST }, () => new Vector4(0, 0, -1, 0));
export const falls = uniformArray<'vec4'>(FALLS, 'vec4');

/** Height, and slope along x and z, at a place in the world with `room` metres to the ice. */
export const swell = Fn(([p, room]: [Node<'vec2'>, Node<'float'>]) => {
  const w = vec3(0).toVar(), wide = WAVE.wide ** 2;
  Loop(MOST, ({ i }) => {
    const f = falls.element(i);
    If(f.z.greaterThan(0), () => {
      const d = p.sub(f.xy).toVar(), r = length(d).toVar(), u = r.sub(f.z.mul(WAVE.speed)).toVar();
      If(abs(u).lessThanEqual(WAVE.wide * 2.6), () => {
        const size = f.w.mul(exp(f.z.div(-WAVE.fade))).mul(min(1, float(LASTS).sub(f.z).div(1.5))).mul(min(1, f.z.mul(1.8))).mul(exp(u.mul(u).div(-wide))).div(sqrt(r.div(WAVE.spread).add(1))).toVar();
        const crest = cos(u.mul(WAVE.tight)).toVar(), slope = u.mul(-2 / wide).mul(crest).sub(sin(u.mul(WAVE.tight)).mul(WAVE.tight));
        w.addAssign(vec3(size.mul(crest), d.div(max(r, 0.5)).mul(size).mul(slope)));
      });
    });
  });
  return w.mul(mix(WAVE.edge, 1, smoothstep(0, WAVE.shoal, room)));
});
