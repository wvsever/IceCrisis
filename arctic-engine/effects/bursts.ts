/** Splashes of water, puffs of snow and splinters of ice: a burst at one place that follows from its age alone. */
import { Group, InstancedMesh, OctahedronGeometry, Vector4 } from 'three';
import { cameraPosition, cos, exp, Fn, hash, instanceIndex, length, min, mix, mod, positionGeometry, pow, select, sin, smoothstep, step, uniformArray, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import type { Air } from './air.ts';
import { flecks, index as n, type F, type Flecks, type V3 } from './flecks.ts';

/** How many bursts there can be at once, and how many flecks and chips of ice each has. */
const SLOTS = 20, EACH = 480, CHIPS = 26, LIFE = 2.6;
/**
 * Splashes of water, puffs of snow and breaking ice. Everything a burst does follows from its age, so the graphics card works
 * it out by itself. In water a crown goes up first, drops fly out of it and fall back, and mist stays behind and goes with the wind.
 */
export class Bursts {
  readonly root = new Group(); private readonly flecks: Flecks; private readonly chips: InstancedMesh; private readonly live: { age: number; power: number }[] = [];
  /** Place and age; power, whether it is snow, chance, and whether ice broke. */
  private readonly places: Vector4[] = []; private readonly kinds: Vector4[] = [];
  constructor(air: Pick<Air, 'white' | 'wind'>) {
    const white = air.white, windWay = air.wind.way, windSpeed = air.wind.speed;
    for (let k = 0; k < SLOTS; k++) { this.places.push(new Vector4(0, -50, 0, 99)); this.kinds.push(new Vector4()); this.live.push({ age: 99, power: 0 }); }
    const places = uniformArray(this.places, 'vec4'), kinds = uniformArray(this.kinds, 'vec4');
    const slot = (each: number) => { const k = instanceIndex.div(each).toInt(), place = (places.element(k) as unknown as Node<'vec4'>).toVar(), kind = (kinds.element(k) as unknown as Node<'vec4'>).toVar(), own = mod(n, each).toVar(), luck = (m: number) => hash(n.add(kind.z.mul(613)).add(m * 4517)) as unknown as F; return { place, kind, own, luck, age: place.w }; };
    this.flecks = flecks(SLOTS * EACH, 3, () => {
      const { place, kind, own, luck, age } = slot(EACH), snow = kind.y, power = kind.x, root = power.sqrt().toVar(), part = own.div(EACH).toVar();
      // Water: three parts in ten are the crown, five drops, two mist. Snow: four in ten are grains, the rest is powder.
      const crown = part.lessThan(0.3).and(snow.lessThan(0.5)), mist = select(snow.greaterThan(0.5), part.greaterThan(0.4), part.greaterThan(0.82)), turn = select(crown, own.div(EACH * 0.3), luck(1)).mul(6.2832).add(luck(2).mul(0.12)).toVar(), l3 = luck(3).toVar(), l4 = luck(4).toVar();
      const out = select(mist, l3.mul(1.7).add(0.3), select(crown, l3.mul(0.35).add(1.25), l3.mul(l3).mul(2.6).add(0.25))).mul(root), up = select(mist, l4.mul(1.5).add(0.5), select(crown, l4.mul(1.3).add(2.9), l4.mul(l4).mul(4.6).add(1.7))).mul(root).mul(snow.mul(-0.45).add(1));
      // The air stops small things sooner: `slow` is how many seconds that takes. After it they go with the wind and sink at a steady pace.
      const slow = select(mist, snow.mul(0.2).add(0.35), select(snow.greaterThan(0.5), 0.45, 1.6)).toVar(), gone = exp(age.div(slow).negate()).oneMinus().mul(slow).toVar(), then = age.sub(gone), sink = select(mist, -0.35, slow.mul(-9.81)), wind = windSpeed.mul(select(mist, 0.35, 0.25));
      const v = vec3(sin(turn).mul(out), up, cos(turn).mul(out)).toVar(), ring = root.mul(select(mist, 0.2, 0.3)), fly = v.mul(gone).add(vec3(windWay.x.mul(wind), sink, windWay.y.mul(wind)).mul(then)).add(vec3(sin(turn).mul(ring), 0, cos(turn).mul(ring)));
      const p = place.xyz.add(fly).toVar(), speed = mix(vec3(windWay.x.mul(wind), sink, windWay.y.mul(wind)), v, exp(age.div(slow).negate()));
      const fade = select(mist, smoothstep(0, 0.12, age).mul(smoothstep(snow.mul(-0.7).add(2.1), 0.25, age)).mul(snow.mul(-0.05).add(0.1)), smoothstep(-0.06, 0.02, fly.y).mul(smoothstep(1.9, 0.9, age)).mul(0.85));
      const few = step(luck(6), power.mul(1.5).add(0.2)), wide = select(mist, luck(5).mul(luck(5)).mul(0.6).add(0.14).mul(age.mul(1.9).add(0.55)).mul(min(root, 1.2)), luck(5).mul(luck(5)).mul(0.055).add(snow.mul(-0.012).add(0.022)));
      // Drops let the sea and the sky through; only the light in them is white.
      const drop = mix(vec3(0.62, 0.78, 0.84), vec3(1, 1, 1), luck(7)).mul(white), powder = mix(vec3(0.74, 0.82, 0.89), vec3(1, 1, 1), pow(luck(7), 0.6)).mul(white);
      return { at: p as unknown as V3, run: select(mist, vec3(0, 0, 0), speed.mul(0.022)) as unknown as V3, wide: wide as unknown as F, colour: select(mist.or(snow.greaterThan(0.5)), powder, drop) as unknown as V3, alpha: fade.mul(few).mul(smoothstep(0.8, 2.5, length(p.sub(cameraPosition)))) as unknown as F };
    });
    // Splinters of ice: they turn as they fly, fall back, and bob for a moment in the water.
    const m = new MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0, flatShading: true }); m.colorNode = mix(vec3(0.72, 0.87, 0.93), vec3(0.97, 0.98, 1), hash(n.add(5))) as unknown as V3;
    m.positionNode = Fn(() => {
      const { place, kind, luck, age } = slot(CHIPS), root = kind.x.sqrt(), a = luck(1).mul(6.2832).toVar(), out = luck(2).mul(1.9).add(0.3).mul(root), up = luck(3).mul(3).add(1.6).mul(root), size = pow(luck(4), 2).mul(0.13).add(0.035).mul(kind.w).mul(smoothstep(LIFE, LIFE - 0.7, age));
      const land = up.mul(2 / 9.81).toVar(), t = min(age, land), spin = t.mul(luck(5).mul(9).add(3)).add(luck(6).mul(6.28)).toVar(), flat = positionGeometry.mul(vec3(1, luck(7).mul(0.35).add(0.2), luck(8).mul(0.6).add(0.4))).mul(size).toVar();
      const x = vec3(flat.x.mul(cos(spin)).sub(flat.y.mul(sin(spin))), flat.x.mul(sin(spin)).add(flat.y.mul(cos(spin))), flat.z), turned = vec3(x.x.mul(cos(a)).add(x.z.mul(sin(a))), x.y, x.z.mul(cos(a)).sub(x.x.mul(sin(a))));
      return turned.add(place.xyz).add(vec3(sin(a).mul(out).mul(t), up.mul(t).sub(t.mul(t).mul(4.905)).sub(place.y.mul(step(land, age))), cos(a).mul(out).mul(t)));
    })() as unknown as V3;
    this.chips = new InstancedMesh(new OctahedronGeometry(1, 0), m, SLOTS * CHIPS); this.chips.frustumCulled = false; this.flecks.visible = this.chips.visible = false; this.root.add(this.flecks, this.chips);
  }
  add(x: number, y: number, z: number, power: number, snow = false) {
    // A free place, or else the one that is nearest its end; a footstep never takes the place of a splash that has just begun.
    let k = this.live.findIndex((l) => l.age > LIFE); if (k < 0) { const left = this.live.map((l) => (1 - l.age / LIFE) * l.power); k = left.indexOf(Math.min(...left)); if (left[k]! > power) return; }
    this.live[k] = { age: 0, power }; this.places[k]!.set(x, y, z, 0); this.kinds[k]!.set(power, snow ? 1 : 0, Math.random(), !snow && power > 1.4 ? 1 : 0); this.show();
  }
  update(seconds: number) { if (!this.flecks.visible) return; this.live.forEach((l, k) => { l.age += seconds; this.places[k]!.w = l.age; }); this.show(); }
  /** Draws no more than up to the last one that lives. */
  private show() {
    let last = -1, ice = -1; this.live.forEach((l, k) => { if (l.age < (this.kinds[k]!.y ? 1.5 : LIFE)) { last = k; if (this.kinds[k]!.w) ice = k; } });
    this.flecks.visible = last >= 0; this.flecks.geometry.instanceCount = (last + 1) * EACH; this.chips.visible = ice >= 0; this.chips.count = (ice + 1) * CHIPS;
  }
}
