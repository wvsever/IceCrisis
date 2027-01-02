/**
 * What blows leave on the car: dents, scratches, a bumper that hangs down and lamps that are broken. Only looks: the rules keep their own account of the harm.
 * The shapes stay as they are; a few numbers tell the graphics card where to push them in. Places are in the car's own metres, +x its left side, +z its nose.
 */
import { Vector4 } from 'three';
import { Fn, If, clamp, float, smoothstep, uniform, uniformArray, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { RALLY_CAR } from '../../../../arctic-engine/sim/car.ts';

type Vec3 = Node<'vec3'>; type Float = Node<'float'>; type Vec4 = Node<'vec4'>;
/** One dent: its middle, which way it goes in, how deep and how wide. */
export interface Dent { at: [number, number, number]; way: [number, number, number]; deep: number; wide: number }
/** Blows softer than this, in metres a second, leave no dent, and from this on they break lamps and bumpers. */
export const DENTS = 2, BREAKS = 3.5;
const MOST = 6, { half: HALF, nose: NOSE, tail: TAIL } = RALLY_CAR.body;
/** The lamps: four on the bar, those of the nose, and those of the tail; each pair from right to left. */
export const LAMPS: readonly (readonly [number, number, number])[] = [[-0.42, 0.885, 1.83], [-0.14, 0.885, 1.83], [0.14, 0.885, 1.83], [0.42, 0.885, 1.83], [-0.527, 0.61, 1.89], [0.527, 0.61, 1.89], [-0.58, 0.757, -1.87], [0.58, 0.757, -1.87]];

/** The dent of a blow of `hard` metres a second at a place on the outline. */
export function dentOf(x: number, z: number, hard: number): Dent {
  const gaps = [HALF - Math.abs(x), NOSE - z, z - TAIL], side = gaps.indexOf(Math.min(...gaps)), deep = Math.max(0, hard - 1) * 0.013;
  if (side) { const way = side === 1 ? -1 : 1; return { at: [x, 0.6, side === 1 ? NOSE : TAIL], way: [-Math.sign(x) * 0.18 * Math.min(1, Math.abs(x)), 0, way], deep: Math.min(0.15, deep), wide: 0.42 + Math.min(0.2, hard * 0.012) }; }
  // Behind a door sits somebody, and behind an arch turns a wheel.
  const wheel = Math.min(Math.abs(z - RALLY_CAR.front), Math.abs(z + RALLY_CAR.rear)) < 0.5; return { at: [Math.sign(x) * 0.84, 0.64, z], way: [-Math.sign(x), 0, 0], deep: Math.min(wheel ? 0.035 : 0.07, deep), wide: 0.4 + Math.min(0.15, hard * 0.01) };
}

export class Dents {
  readonly all: Dent[] = []; readonly broken = LAMPS.map(() => false); /** How far the bumpers hang down, in metres, and on which side: 1 left, -1 right. */ readonly loose = { front: 0, frontSide: 1, rear: 0, rearSide: 1 };
  private readonly places = Array.from({ length: MOST }, () => new Vector4()); private readonly ways = Array.from({ length: MOST }, () => new Vector4(0, 0, 0, 1)); private readonly many = uniform(0); private readonly hangs = uniform(new Vector4(0, 1, 0, 1)); /** 1 for a broken lamp. A new Vector4 ends in a one. */ private readonly bar = uniform(new Vector4(0, 0, 0, 0)); private readonly rest = uniform(new Vector4(0, 0, 0, 0));
  private readonly at = uniformArray(this.places, 'vec4'); private readonly way = uniformArray(this.ways, 'vec4');
  get any() { return this.all.length > 0; }
  /** Share of the lamps of the nose that still shine. */
  get shine() { return this.broken.slice(0, 6).filter((b) => !b).length / 6; }

  /** A blow at a place in the axes of the car. */
  hit(x: number, z: number, hard: number) {
    if (hard < DENTS) return; this.add(dentOf(x, z, hard), hard);
  }
  /** It came down on its body: on its roof or not. */
  fell(hard: number, over: boolean) { if (over && hard >= DENTS) this.add({ at: [0.1, 1.4, -0.35], way: [0, -1, 0], deep: Math.min(0.05, hard * 0.008), wide: 0.75 }, 0); }
  clear() { if (!this.any) return; this.all.length = 0; this.broken.fill(false); Object.assign(this.loose, { front: 0, rear: 0 }); this.tell(); }
  /** What hangs loose shakes as the car drives. */
  shake(time: number, speed: number) { const { front, rear } = this.loose; if (!front && !rear) return; const k = 1 + Math.sin(time * 31) * Math.sin(time * 17) * Math.min(1, speed / 25) * 0.22; this.hangs.value.x = front * k; this.hangs.value.z = rear * k; }

  private add(d: Dent, hard: number) {
    // A second blow at the same place makes one dent deeper.
    const old = this.all.find((o) => Math.hypot(o.at[0] - d.at[0], o.at[1] - d.at[1], o.at[2] - d.at[2]) < 0.3);
    if (old) { const most = Math.max(old.deep, d.deep); old.deep = Math.min(most * 1.25, Math.abs(old.way[2]) > 0.5 ? 0.17 : old.way[1] ? 0.06 : Math.max(0.045, most)); old.wide = Math.max(old.wide, d.wide); }
    else { if (this.all.length === MOST) this.all.splice(this.all.indexOf(this.all.reduce((a, b) => (b.deep < a.deep ? b : a))), 1); this.all.push(d); }
    if (hard >= BREAKS) {
      LAMPS.forEach((l, n) => { if (Math.hypot(l[0] - d.at[0], l[1] - d.at[1], l[2] - d.at[2]) < d.wide * 0.9) this.broken[n] = true; });
      const hang = Math.min(0.085, 0.03 + (hard - BREAKS) * 0.006), side = Math.sign(d.at[0]) || 1; if (d.at[2] > 1.5 && hang > this.loose.front) Object.assign(this.loose, { front: hang, frontSide: side }); if (d.at[2] < -1.5 && hang > this.loose.rear) Object.assign(this.loose, { rear: hang, rearSide: side });
    }
    this.tell();
  }
  private tell() {
    const { all, broken: b, loose } = this; all.forEach(({ at, way, deep, wide }, n) => { this.places[n]!.set(...at, deep); this.ways[n]!.set(...way, wide); }); for (let n = all.length; n < MOST; n++) this.places[n]!.w = 0; this.many.value = all.length; this.hangs.value.set(loose.front, loose.frontSide, loose.rear, loose.rearSide);
    const on = (n: number) => (b[n] ? 1 : 0); this.bar.value.set(on(0), on(1), on(2), on(3)); this.rest.value.set(on(4), on(5), on(6), on(7));
  }

  // ---- For the materials ----
  /** How much of each dent reaches a place, and how far it is pushed: xyz, and in w how much it is scratched. Sheet metal folds, so it is not a smooth bowl. */
  private pushed(p: Vec3): Vec4 {
    return Fn(() => {
      const way = vec3(0).toVar(), worn = float(0).toVar(), fold = p.dot(vec3(19, 27, 15)).sin().mul(p.dot(vec3(-13, 21, 24)).sin()).mul(0.3).add(1).toVar();
      for (let n = 0; n < MOST; n++) { const at = this.at.element(n) as unknown as Vec4, to = this.way.element(n) as unknown as Vec4, far = p.sub(at.xyz).div(to.w), near = far.dot(far).oneMinus().max(0).toVar(), much = near.mul(near).mul(at.w).toVar(); way.addAssign(to.xyz.mul(much).mul(fold)); worn.addAssign(much.mul(14)); }
      return vec4(way, worn.min(1));
    })() as unknown as Vec4;
  }
  /** A place of the body with all that happened to it. `free`: 0 for what must stay, such as the driver. */
  moved(p: Vec3, free: Float = float(1) as unknown as Float): Vec3 {
    return Fn(() => {
      const out = vec3(p).toVar(); If(this.many.greaterThan(0), () => {
        const hang = this.hangs, sag = (amount: Float, side: Float) => amount.mul(p.x.mul(side).mul(0.62).add(0.5).max(0)), fore = smoothstep(0.481, 0.477, p.y).mul(smoothstep(1.6, 1.8, p.z)).mul(sag(hang.x as unknown as Float, hang.y as unknown as Float)), aft = smoothstep(0.521, 0.517, p.y).mul(smoothstep(-1.66, -1.8, p.z)).mul(sag(hang.z as unknown as Float, hang.w as unknown as Float));
        out.addAssign(this.pushed(p).xyz.mul(free)); out.addAssign(vec3(0, fore.add(aft).negate(), fore.sub(aft).mul(0.45)));
      }); return out;
    })() as unknown as Vec3;
  }
  /** The direction of the surface there. */
  facing(p: Vec3, n: Vec3, free: Float = float(1) as unknown as Float): Vec3 {
    return Fn(() => {
      const out = vec3(n).toVar(); If(this.many.greaterThan(0), () => {
        const e = 0.008, rise = (q: Vec3) => this.pushed(q).xyz.dot(n), here = rise(p).toVar(), slope = vec3(rise(p.add(vec3(e, 0, 0)) as unknown as Vec3), rise(p.add(vec3(0, e, 0)) as unknown as Vec3), rise(p.add(vec3(0, 0, e)) as unknown as Vec3)).sub(here).div(e);
        out.assign(n.sub(slope.mul(free)).normalize());
      }); return out;
    })() as unknown as Vec3;
  }
  /** How much the paint is scratched, 0 to 1. */
  worn(p: Vec3): Float { return Fn(() => { const out = float(0).toVar(); If(this.many.greaterThan(0), () => { out.assign(this.pushed(p).w); }); return out; })() as unknown as Float; }
  /** 1 for the glass and the bowls of a broken lamp. */
  dead(p: Vec3): Float {
    const bar = smoothstep(0.765, 0.77, p.y).mul(smoothstep(1.5, 1.55, p.z)), k = p.x.add(0.42).div(0.28).round(), { bar: b, rest: r } = this, is = (n: number) => clamp(float(1).sub(k.sub(n).abs()), 0, 1);
    const way = smoothstep(-0.001, 0.001, p.x), bars = b.x.mul(is(0)).add(b.y.mul(is(1))).add(b.z.mul(is(2))).add(b.w.mul(is(3))), nose = r.x.mul(way.oneMinus()).add(r.y.mul(way)).mul(smoothstep(1.5, 1.55, p.z)), tail = r.z.mul(way.oneMinus()).add(r.w.mul(way)).mul(smoothstep(-1.5, -1.55, p.z)).mul(smoothstep(0.87, 0.86, p.y));
    return bars.mul(bar).add(nose.mul(bar.oneMinus())).add(tail) as unknown as Float;
  }
}
