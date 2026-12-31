/** Waves that run out in rings from where something fell into the water, and the wake of a ship, on the graphics card. The numbers come from the rules of the game, which work out the same waves. */
import { Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { SHARP } from '../sim/sea.ts';
import { abs, cos, exp, float, Fn, If, length, Loop, max, min, mix, sin, smoothstep, sqrt, uniform, uniformArray, vec2, vec3 } from 'three/tsl';

export const MOST = 6;
/** Speed, waves in a ring, width of the ring, seconds and metres in which it fades, share that is left at the edge of the ice and metres to where it is whole, and seconds that it lasts. */
export interface Rings { speed: number; tight: number; wide: number; fade: number; spread: number; edge: number; shoal: number; lasts: number }
/** Where the wake begins (x, z), the way the ship heads, and height and phase at this moment. `is`: metres between crests, half its width, and metres after which it is lower by two thirds. */
export interface Wake { x: number; z: number; ax: number; az: number; high: number; phase: number; is: { long: number; wide: number; fades: number } }

/** `RISE`: metres behind the stern over which the wake rises. */
export function makeSwell(WAVE: Rings, RISE: number) {
  /** Place (x and z), seconds since the impact and height of up to six falls. No fall is there while the seconds are below zero. */
  const FALLS = Array.from({ length: MOST }, () => new Vector4(0, 0, -1, 0));
  const falls = uniformArray<'vec4'>(FALLS, 'vec4');

  /** The wake of a ship. Where it begins and where the ship heads; its height now, its phase, 2 pi over its length and how wide it is; and after how many metres it fades. */
  const WAKE = [new Vector4(), new Vector4(), new Vector4(1)] as const, [wakeAt, wakeIs, wakeOld] = WAKE.map((v) => uniform(v)) as unknown as [Node<'vec4'>, Node<'vec4'>, Node<'vec4'>];
  function setWake(w?: Wake) { if (!w) { WAKE[1].set(0, 0, 1, 1); return; } WAKE[0].set(w.x, w.z, w.ax, w.az); WAKE[1].set(w.high, w.phase % (Math.PI * 2), (Math.PI * 2) / w.is.long, w.is.wide); WAKE[2].x = w.is.fades; }

  /** Height, and slope along x and z, at a place in the world with `room` metres to the ice. */
  const swell = Fn(([p, room]: [Node<'vec2'>, Node<'float'>]) => {
    const w = vec3(0).toVar(), wide = WAVE.wide ** 2;
    Loop(MOST, ({ i }) => {
      const f = falls.element(i);
      If(f.z.greaterThan(0), () => {
        const d = p.sub(f.xy).toVar(), r = length(d).toVar(), u = r.sub(f.z.mul(WAVE.speed)).toVar();
        If(abs(u).lessThanEqual(WAVE.wide * 2.6), () => {
          const size = f.w.mul(exp(f.z.div(-WAVE.fade))).mul(min(1, float(WAVE.lasts).sub(f.z).div(1.5))).mul(min(1, f.z.mul(1.8))).mul(exp(u.mul(u).div(-wide))).div(sqrt(r.div(WAVE.spread).add(1))).toVar();
          const crest = cos(u.mul(WAVE.tight)).toVar(), slope = u.mul(-2 / wide).mul(crest).sub(sin(u.mul(WAVE.tight)).mul(WAVE.tight));
          w.addAssign(vec3(size.mul(crest), d.div(max(r, 0.5)).mul(size).mul(slope)));
        });
      });
    });
    If(wakeIs.x.greaterThan(0), () => {
      const d = p.sub(wakeAt.xy).toVar(), way = wakeAt.zw, aft = d.dot(way).negate().toVar(), side = d.y.mul(way.x).sub(d.x.mul(way.y)).toVar(), wide2 = wakeIs.w.mul(wakeIs.w).toVar();
      If(aft.greaterThan(0).and(aft.lessThan(wakeOld.x.mul(6))).and(abs(side).lessThan(wakeIs.w.mul(3))), () => {
        const k = wakeIs.z, at = k.mul(aft).sub(wakeIs.y).toVar(), up = exp(aft.mul(aft).div(-(RISE ** 2))).toVar(), size = wakeIs.x.mul(exp(aft.div(wakeOld.x).negate())).mul(exp(side.mul(side).div(wide2).negate())).toVar(), much = size.mul(up.oneMinus()).toVar();
        const crest = cos(at).add(cos(at.mul(2)).mul(SHARP)).toVar(), h = much.mul(crest).toVar(), out = side.mul(h).mul(-2).div(wide2).toVar();
        const back = size.mul(aft.mul(2 / RISE ** 2).mul(up).sub(up.oneMinus().div(wakeOld.x))).mul(crest).sub(much.mul(k).mul(sin(at).add(sin(at.mul(2)).mul(2 * SHARP)))).toVar();
        w.addAssign(vec3(h, way.mul(back).negate().add(vec2(way.y.negate(), way.x).mul(out))));
      });
    });
    return w.mul(mix(WAVE.edge, 1, smoothstep(0, WAVE.shoal, room)));
  });
  return { FALLS, falls, setWake, swell };
}
