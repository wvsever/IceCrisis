/** Splashes of water, puffs of snow and splinters of ice: a burst at one place that follows from its age alone. */
import { BufferAttribute, DoubleSide, Group, InstancedBufferGeometry, InstancedMesh, Mesh, OctahedronGeometry, Vector4 } from 'three';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, dot, exp, float, floor, Fn, hash, If, instanceIndex, length, max, min, mix, positionGeometry, pow, select, sin, smoothstep, step, texture, uniformArray, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { MeshStandardNodeMaterial, NodeMaterial, type Node } from 'three/webgpu';
import { NOISE } from '../tsl/noise.ts';
import type { Air } from './air.ts';
import { index as n, stretched, type F, type Reveals, type V2, type V3, type V4 } from './flecks.ts';

/** How many bursts there can be at once, how many flecks and chips of ice each has, and for how many seconds at most one is seen. Of snow there are only `GRAINS`. */
const SLOTS = 20, EACH = 800, GRAINS = 480, CHIPS = 26, LIFE = 2.6;
/** Of the flecks of a splash, so many are mist and the others drops. */ const MIST = 44;
/** Parts of the sheet of water: around, and from the sea up to its rim. */ const AROUND = 88, UP = 9;
/** Seconds after which nothing is left in the air of a splash, and of a puff of snow. */ const WET = 1.7, DRY = 1.5;
/** Metres a second at which the rim of the water goes up and outward, and how far from the middle it starts, for a power of 1. */ const RISES = 3.9, SPREADS = 1.5, STARTS = 0.3;
const FALL = 9.81;

/** One burst: the corners of all its flecks, and then the sheet. x and y are the corner, or the way around and up; z is the number of the fleck, or -1 in the sheet. */
function shape() {
  const at = new Float32Array((EACH * 4 + (AROUND + 1) * (UP + 1)) * 3), index: number[] = [], sheet = EACH * 4;
  // The sheet comes first: its drops and mist lie over it.
  for (let u = 0; u <= AROUND; u++) for (let v = 0; v <= UP; v++) at.set([u / AROUND, v / UP, -1], (sheet + u * (UP + 1) + v) * 3);
  for (let u = 0; u < AROUND; u++) for (let v = 0; v < UP; v++) { const a = sheet + u * (UP + 1) + v, b = a + UP + 1; index.push(a, b, b + 1, a, b + 1, a + 1); }
  for (let k = 0; k < EACH; k++) { at.set([-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k], k * 12); index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); }
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setIndex(index); return g;
}
/**
 * Splashes of water, puffs of snow and breaking ice. Everything a burst does follows from its age, so the graphics card works it out by itself.
 * In water a ragged sheet is thrown up all around and tears while it falls back; drops leave its rim and follow their own way; a little mist stays behind and goes with the wind.
 */
export class Bursts {
  readonly root = new Group(); /** What is soft and thin in it, in one draw. With `reveals` it has to be laid over the finished scene, see `How.over`. */ readonly soft: Mesh<InstancedBufferGeometry, NodeMaterial>; private readonly chips: InstancedMesh; private readonly live: { age: number; power: number }[] = [];
  /** Place and age; power, whether it is snow, chance, and whether ice broke. */
  private readonly places: Vector4[] = []; private readonly kinds: Vector4[] = [];
  constructor(air: Pick<Air, 'white' | 'wind'>, reveals: Reveals = null) {
    for (let k = 0; k < SLOTS; k++) { this.places.push(new Vector4(0, -50, 0, 99)); this.kinds.push(new Vector4()); this.live.push({ age: 99, power: 0 }); }
    const places = uniformArray(this.places, 'vec4'), kinds = uniformArray(this.kinds, 'vec4');
    /** For the chips. */ const slot = (each: number) => { const k = instanceIndex.div(each).toInt(), place = (places.element(k) as unknown as Node<'vec4'>).toVar(), kind = (kinds.element(k) as unknown as Node<'vec4'>).toVar(), luck = (m: number) => hash(n.add(kind.z.mul(613)).add(m * 4517)) as unknown as F; return { place, kind, luck, age: place.w }; };
    this.soft = this.splashing(air, places.element(instanceIndex) as unknown as V4, kinds.element(instanceIndex) as unknown as V4, reveals);
    // Splinters of ice: they turn as they fly, fall back, and bob for a moment in the water.
    const m = new MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0, flatShading: true }); m.colorNode = mix(vec3(0.72, 0.87, 0.93), vec3(0.97, 0.98, 1), hash(n.add(5))) as unknown as V3;
    m.positionNode = Fn(() => {
      const { place, kind, luck, age } = slot(CHIPS), root = kind.x.sqrt(), a = luck(1).mul(6.2832).toVar(), out = luck(2).mul(1.9).add(0.3).mul(root), up = luck(3).mul(3).add(1.6).mul(root), size = pow(luck(4), 2).mul(0.13).add(0.035).mul(kind.w).mul(smoothstep(LIFE, LIFE - 0.7, age));
      const land = up.mul(2 / 9.81).toVar(), t = min(age, land), spin = t.mul(luck(5).mul(9).add(3)).add(luck(6).mul(6.28)).toVar(), flat = positionGeometry.mul(vec3(1, luck(7).mul(0.35).add(0.2), luck(8).mul(0.6).add(0.4))).mul(size).toVar();
      const x = vec3(flat.x.mul(cos(spin)).sub(flat.y.mul(sin(spin))), flat.x.mul(sin(spin)).add(flat.y.mul(cos(spin))), flat.z), turned = vec3(x.x.mul(cos(a)).add(x.z.mul(sin(a))), x.y, x.z.mul(cos(a)).sub(x.x.mul(sin(a))));
      return turned.add(place.xyz).add(vec3(sin(a).mul(out).mul(t), up.mul(t).sub(t.mul(t).mul(4.905)).sub(place.y.mul(step(land, age))), cos(a).mul(out).mul(t)));
    })() as unknown as V3;
    this.chips = new InstancedMesh(new OctahedronGeometry(1, 0), m, SLOTS * CHIPS); this.chips.frustumCulled = false; this.soft.visible = this.chips.visible = false; this.root.add(this.soft, this.chips);
  }
  private splashing(air: Pick<Air, 'white' | 'wind'>, where: V4, what: V4, reveals: Reveals) {
    const white = air.white, windWay = air.wind.way, windSpeed = air.wind.speed, cloud = (at: unknown) => texture(NOISE, at as V2).r as unknown as F;
    const look = varyingProperty('vec4', 'vBurst'), spot = varyingProperty('vec2', 'vSpot'), deep = varyingProperty('float', 'vAhead'), /** 0 mist and snow, 1 drops, 2 the sheet; age; chance; power. */ sort = varyingProperty('vec4', 'vSort');
    const m = new NodeMaterial(); m.name = 'Splashes'; m.transparent = true; m.depthWrite = false; m.fog = false; m.side = DoubleSide;
    m.vertexNode = Fn(() => {
      const place = where.toVar(), kind = what.toVar(), age = place.w, power = kind.x, snow = kind.y, root = power.sqrt().toVar(), own = positionGeometry.z, to = vec4(0, 0, 2, 1).toVar(), chance = kind.z.mul(41).toVar();
      /** How high the rim goes at a place around it, 0 to 1: a few high tongues with low places between them. */
      const rim = (a: F) => { const t = a.mul(6.2832); return sin(t.mul(3).add(chance)).mul(0.24).add(sin(t.mul(7).add(chance.mul(2.3))).mul(0.17)).add(sin(t.mul(16).add(chance.mul(3.7))).mul(0.12)).add(0.5) as unknown as F; };
      If(own.lessThan(0), () => {
        // Each height of the sheet left the sea at its own moment, the rim first, and has flown by itself since then.
        const a = positionGeometry.x as unknown as F, s = positionGeometry.y as unknown as F, high = rim(a).toVar(), t = max(age.sub(s.oneMinus().mul(0.13).mul(root)), 0).toVar(), turn = a.mul(6.2832).toVar();
        const up = root.mul(RISES).mul(high.mul(0.62).add(0.52)).mul(s.mul(0.45).add(0.55)).toVar(), y = up.mul(t).sub(t.mul(t).mul(FALL / 2)).toVar();
        const r = root.mul(STARTS).mul(sin(turn.mul(2).add(chance)).mul(0.12).add(1)).add(root.mul(SPREADS).mul(s.mul(s).mul(0.75).add(0.5)).mul(high.mul(0.3).add(0.85)).mul(t).mul(t.mul(0.7).add(0.75))).toVar();
        const p = place.xyz.add(vec3(sin(turn).mul(r), max(y, -0.04), cos(turn).mul(r))).toVar(), c = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))).toVar();
        look.assign(vec4(high, y, 0, smoothstep(0.8, 2.2, length(p.sub(cameraPosition))))); spot.assign(vec2(a, s)); sort.assign(vec4(2, age.div(root), kind.z, power)); deep.assign(c.w);
        If(snow.lessThan(0.5).and(age.lessThan(root.mul(0.5))), () => { to.assign(c); });
      }).Else(() => {
        const luck = (k: number) => hash(own.add(float(instanceIndex).mul(EACH)).add(kind.z.mul(613)).add(k * 4517)) as unknown as F, l3 = luck(3).toVar(), l4 = luck(4).toVar(), l5 = luck(5).toVar(), isSnow = snow.greaterThan(0.5).toVar();
        const mist = select(isSnow, own.greaterThan(GRAINS * 0.4), own.lessThan(MIST)).toVar(), drop = isSnow.or(mist).not().toVar();
        // Drops come off the tongues of the rim in strings: what belongs to one goes nearly the same way, some of it faster.
        const tongue = floor(luck(1).mul(19)).toVar(), strays = luck(8).lessThan(0.25), lot = hash(tongue.add(chance)) as unknown as F, a = select(strays, luck(2), tongue.add(lot.mul(0.8)).add(luck(2).sub(0.5).mul(0.3)).div(19)).toVar(), turn = a.mul(6.2832).add(luck(2).mul(0.12)).toVar(), high = rim(a as unknown as F).toVar();
        /** Few are large. */ const large = pow(l5, 7).toVar();
        const dropOut = l4.mul(0.55).add(0.75).add(lot.mul(0.35)).mul(SPREADS), dropUp = high.mul(0.62).add(0.5).mul(mix(0.35, 1.28, l3.sqrt())).mul(RISES), snowOut = select(mist, l3.mul(1.7).add(0.3), l3.mul(l3).mul(2.6).add(0.25)), snowUp = select(mist, l4.mul(1.5).add(0.5), l4.mul(l4).mul(4.6).add(1.7)).mul(0.55);
        const out = select(isSnow, snowOut, select(mist, l3.mul(1.5).add(0.5), dropOut)).mul(root), up = select(isSnow, snowUp, select(mist, l4.mul(2.1).add(0.9), dropUp)).mul(root);
        // The air stops small things sooner: `slow` is how many seconds that takes. After it they go with the wind and sink at a steady pace.
        const slow = select(isSnow, select(mist, 0.55, 0.45), select(mist, 0.3, large.mul(3).add(1.1))).toVar(), gone = exp(age.div(slow).negate()).oneMinus().mul(slow).toVar(), then = age.sub(gone), sink = select(mist, -0.35, slow.mul(-FALL)), wind = windSpeed.mul(select(mist, 0.35, select(isSnow, 0.25, 0.06)));
        const v = vec3(sin(turn).mul(out), up, cos(turn).mul(out)).toVar(), ring = root.mul(select(mist, 0.2, STARTS)), fly = v.mul(gone).add(vec3(windWay.x.mul(wind), sink, windWay.y.mul(wind)).mul(then)).add(vec3(sin(turn).mul(ring), 0, cos(turn).mul(ring))).toVar();
        const p = place.xyz.add(fly).toVar(), speed = mix(vec3(windWay.x.mul(wind), sink, windWay.y.mul(wind)), v, exp(age.div(slow).negate()));
        const fade = select(mist, smoothstep(0, 0.09, age).mul(smoothstep(select(isSnow, 1.4, 1.3), 0.25, age)).mul(select(isSnow, 0.05, 0.15)), smoothstep(-0.06, 0.02, fly.y).mul(smoothstep(1.9, 0.9, age)).mul(select(isSnow, 0.85, 0.95)));
        const few = step(luck(6), power.mul(1.5).add(0.2)).mul(select(isSnow, step(own, GRAINS - 1), 1)), wide = select(mist, l5.mul(l5).mul(0.6).add(select(isSnow, 0.14, 0.3)).mul(age.mul(1.9).add(0.55)).mul(min(root, 1.2)), select(isSnow, l5.mul(l5).mul(0.055).add(0.01), large.mul(0.016).add(l5.mul(0.006)).add(0.006).mul(root)));
        // Drops let the sea and the sky through; only the light in them is white.
        const tone = luck(7), colour = select(drop, mix(vec3(0.5, 0.68, 0.76), vec3(1, 1, 1), tone), mix(vec3(0.74, 0.82, 0.89), vec3(1, 1, 1), pow(tone, 0.6))).mul(white);
        const { place: lies, shown, ahead } = stretched({ at: p as unknown as V3, run: select(mist, vec3(0, 0, 0), speed.mul(select(isSnow, 0.022, 0.012))) as unknown as V3, wide: wide as unknown as F, alpha: fade.mul(few).mul(smoothstep(0.8, 2.5, length(p.sub(cameraPosition)))) as unknown as F }, positionGeometry.xy as unknown as V2);
        to.assign(lies); look.assign(vec4(colour, shown)); spot.assign(positionGeometry.xy); sort.assign(vec4(select(drop, 1, 0), age, l4.add(own.mul(0.37)), select(isSnow, 0, 1))); deep.assign(ahead);
      });
      return to;
    })();
    m.fragmentNode = Fn(() => {
      const to = vec4(0).toVar(), a = spot.x, s = spot.y, age = sort.y, seed = sort.z.mul(7.3), sheet = sort.x.greaterThan(1.5).toVar();
      // Both pictures are read before the ways part: a graphics card finds the right size of one only where all points do the same.
      const first = cloud(select(sheet, vec2(a.mul(5).add(seed), s.mul(0.62).sub(age.mul(0.2)).add(seed)), spot.mul(0.21).add(vec2(sort.z.mul(3.1), sort.z.mul(5.7))))).toVar(), second = cloud(vec2(a.mul(3).add(seed), s.mul(1.3).sub(age.mul(0.6)))).toVar();
      If(sheet, () => {
        // Folds and strings of water that run up the sheet, not much longer than they are wide or it looks like icicles, and lumps that decide where it tears: at the rim first, and in the end everywhere.
        const strings = first, fine = sin(a.mul(620).add(second.mul(23))).mul(0.5).add(0.5), lumps = second.mul(0.5).add(strings.mul(0.42)).add(fine.mul(smoothstep(0.1, 0.34, age)).mul(0.07)).toVar();
        const torn = age.mul(0.95).add(s.mul(s).mul(0.15)).add(0.2), left = smoothstep(torn, torn.add(0.07), lumps).toVar(), thick = smoothstep(0.38, 0.68, strings).toVar(), edge = smoothstep(torn.add(0.16), torn.add(0.03), lumps).mul(smoothstep(0.05, 0.3, age));
        const shine = max(thick.mul(0.75), edge.mul(0.85)).add(s.mul(0.12)).min(1).toVar();
        to.assign(vec4(mix(vec3(0.4, 0.6, 0.68), vec3(0.97, 0.99, 1), shine).mul(white), left.mul(shine.mul(0.46).add(0.14)).mul(smoothstep(0, 0.07, age)).mul(smoothstep(0.46, 0.2, age)).mul(smoothstep(0, 0.07, look.y)).mul(look.w)));
      }).Else(() => {
        const q = spot.mul(spot).oneMinus().max(0).toVar(), full = q.x.mul(q.y).toVar(), soft = full.mul(full.mul(0.6).add(0.4)).toVar();
        // A drop has an edge; mist has none, but it is not even either.
        const wisps = smoothstep(0.3, 0.68, first).mul(1.5);
        // It is a little lens as well: light gathers on one side of it and at its edge, and between them one looks through.
        const far = dot(spot, spot).toVar(), lens = smoothstep(1, 0.6, far).mul(far.mul(0.4).add(0.42).add(smoothstep(0.3, 0, dot(spot.sub(0.3), spot.sub(0.3))))).min(1);
        to.assign(vec4(look.xyz, look.w.mul(select(sort.x.greaterThan(0.5), lens, soft.mul(mix(1, wisps, sort.w))))));
      });
      return reveals ? vec4(to.xyz, to.w.mul(reveals(deep as unknown as F))) : to;
    })();
    const mesh = new Mesh(shape(), m); mesh.frustumCulled = false; mesh.renderOrder = 3; return mesh;
  }
  /** `ice`: pieces of ice fly along, as ice broke there. */
  add(x: number, y: number, z: number, power: number, snow = false, ice = false) {
    // A free place, or else the one that is nearest its end; a footstep never takes the place of a splash that has just begun.
    let k = this.live.findIndex((l) => l.age > LIFE); if (k < 0) { const left = this.live.map((l) => (1 - l.age / LIFE) * l.power); k = left.indexOf(Math.min(...left)); if (left[k]! > power) return; }
    this.live[k] = { age: 0, power }; this.places[k]!.set(x, y, z, 0); this.kinds[k]!.set(power, snow ? 1 : 0, Math.random(), ice ? 1 : 0); this.show();
  }
  update(seconds: number) { if (!this.soft.visible) return; this.live.forEach((l, k) => { l.age += seconds; this.places[k]!.w = l.age; }); this.show(); }
  /** Draws no more than up to the last one that lives. */
  private show() {
    let last = -1, ice = -1; this.live.forEach((l, k) => { const { y: snow, w: broke } = this.kinds[k]!; if (l.age < (broke ? LIFE : snow ? DRY : WET)) { last = k; if (broke) ice = k; } });
    this.soft.visible = last >= 0; this.soft.geometry.instanceCount = last + 1; this.chips.visible = ice >= 0; this.chips.count = (ice + 1) * CHIPS;
  }
}
