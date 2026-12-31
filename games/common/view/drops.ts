import { Group, InstancedMesh, OctahedronGeometry, PlaneGeometry, Vector4 } from 'three';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, cross, dot, exp, float, Fn, hash, If, instanceIndex, length, max, min, mix, mod, normalize, positionGeometry, pow, select, sin, smoothstep, step, texture, uniform, uniformArray, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { MeshStandardNodeMaterial, NodeMaterial, type Node } from 'three/webgpu';
import { NOISE } from '../../ice-race/src/view/noise.ts';
import { grey, hazeAt, toSun } from './finish.ts';
import { flecks, index as n, type F, type Flecks, type V2, type V3 } from './flecks.ts';
import { groundAt } from './ground.ts';
import { seaTime } from './swell.ts';
import { airy } from './weather.ts';
import { across, along, gust, windGone, windSpeed, windWay } from './wind.ts';

const storm = uniform(0), chance = (k: number) => hash(n.add(k * 7919)) as unknown as F, white = vec3(airy as unknown as V3), time = seaTime as unknown as F;
/** A box of things goes with the camera: what leaves on one side comes back on the other. */
const around = (p: V3, box: V3, middle: V3) => mod(p.sub(middle), box).sub(box.mul(0.5)).add(middle) as unknown as V3;
/** 1 inside the box and 0 at its walls. */
const inside = (p: V3, box: V3, middle: V3) => { const d = p.sub(middle).abs().div(box.mul(0.5)); return smoothstep(0.98, 0.78, max(d.x, d.z)).mul(smoothstep(1, 0.85, d.y)) as unknown as F; };

/** Whether something at `p`, and what it leaves behind while the shutter is open, can be in the picture. Most of a box around the camera is not. */
const inView = (p: V3) => { const at = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))).toVar(), room = at.w.add(1.2); return at.w.greaterThan(0).and(at.x.abs().lessThan(room)).and(at.y.abs().lessThan(room.add(1))); };
/** Works something out only for what can be seen: the rest of the snow stays at 0, and is then not drawn. */
const when = (seen: ReturnType<typeof inView>, make: () => F) => { const v = float(0).toVar(); If(seen, () => { v.assign(make()); }); return v as unknown as F; };

/** Falling snow in three depths: a few large soft flakes close by, many ahead, and fine snow far away. Thin close to the eye, so it never hides the ice ahead. */
const falling = () => {
  const kind = mod(n, 32).toVar(), near = kind.lessThan(0.5), mid = kind.lessThan(12.5), eye = cameraPosition;
  const box = select(near, vec3(13, 7, 13), select(mid, vec3(36, 15, 36), vec3(96, 30, 96))).toVar() as unknown as V3, middle = eye.add(vec3(0, box.y.mul(0.16), 0)).toVar() as unknown as V3;
  const s1 = chance(1), s2 = chance(2), s3 = chance(3), heavy = chance(4).toVar(), fall = heavy.mul(0.7).add(0.75), sway = time.mul(heavy.add(0.6)).add(s1.mul(40)).toVar();
  // The wind takes each flake along at nearly its own speed. Eddies move it to and fro, and gusts press it down and forward.
  const carried = windGone.mul(heavy.mul(-0.22).add(1.04)), eddy = vec3(sin(sway).mul(0.45), sin(sway.mul(0.7).add(2)).mul(0.25), cos(sway.mul(0.83)).mul(0.45));
  const p = around(vec3(s1, s2, s3).mul(box).add(vec3(windWay.x.mul(carried), time.mul(fall).negate(), windWay.y.mul(carried))).add(eddy) as unknown as V3, box, middle).toVar();
  const s = along(p.x as unknown as F, p.z as unknown as F), c = across(p.x as unknown as F, p.z as unknown as F), seen = inView(p as unknown as V3).toVar(), g = when(seen as unknown as ReturnType<typeof inView>, () => gust(s, c) as unknown as F), far = length(p.sub(eye)).toVar(), speed = windSpeed.mul(g.mul(0.5).add(0.7));
  const run = vec3(windWay.x.mul(speed).add(cos(sway).mul(0.35)), fall.negate().mul(g.mul(0.5).add(0.8)), windWay.y.mul(speed)).mul(select(near, 0.012, 0.02));
  const alpha = when(seen as unknown as ReturnType<typeof inView>, () => inside(p as unknown as V3, box, middle).mul(smoothstep(1.1, 4.2, far)).mul(select(near, 0.42, 1)).mul(mix(float(1), g.mul(1.1).add(0.45), storm.mul(0.75).add(0.1))).mul(hazeAt(p as unknown as V3).oneMinus().mul(0.85).add(0.15)) as unknown as F);
  return { at: p, run: run as unknown as V3, wide: select(near, 0.04, select(mid, 0.034, 0.044)).mul(pow(chance(5), 2).mul(0.85).add(0.45)) as unknown as F, colour: mix(vec3(grey as unknown as V3), white, 0.86) as unknown as V3, alpha: min(alpha, 1) as unknown as F };
};

/** Where the wind has gathered loose snow: long thin streams that lie along it and travel with it. The same for all that blows over the ice, so grains and veils go together. */
const stream = (s: F, c: F) => texture(NOISE, vec2(s.sub(windGone.mul(0.62)).mul(0.006), c.mul(0.085)) as unknown as V2).level(float(3)).r.mul(0.65).add(texture(NOISE, vec2(s.sub(windGone.mul(0.8)).mul(0.013), c.mul(0.31).add(0.4)) as unknown as V2).level(float(2)).r.mul(0.35)) as unknown as F;
/** How a stream snakes to the side of the wind. */
const snake = (s: F, c: F) => { const p = s.sub(windGone.mul(0.45)); return sin(p.mul(0.33).add(c.mul(0.1))).mul(0.85).add(sin(p.mul(0.83).sub(c.mul(0.17)).add(1.7)).mul(0.24)).add(sin(p.mul(1.9).add(c.mul(0.5))).mul(0.05)) as unknown as F; };
/** From along and across the wind to the place in the world. */
const back = (s: F, c: F) => vec2(s.mul(windWay.x).sub(c.mul(windWay.y)), s.mul(windWay.y).add(c.mul(windWay.x))) as unknown as V2;
const gathered = (s: F, c: F) => smoothstep(mix(0.53, 0.41, storm.sqrt()), mix(0.64, 0.55, storm.sqrt()), stream(s, c)).pow(1.4).mul((gust(s, c) as unknown as F).mul(0.8).add(storm.mul(0.3).add(0.3))) as unknown as F;
/** Only over ice: from the edge it blows out over the water a little and is gone. */
const overIce = (ground: F) => smoothstep(0.28, 0.5, ground) as unknown as F;

const LANE = 58;
/** Single grains that jump along low over the ice. */
const grains = () => {
  const high = pow(chance(3), 3).mul(storm.mul(0.75).add(0.16)).toVar(), pace = high.mul(0.35).add(0.72).add(chance(4).mul(0.14)), box = vec3(LANE, 1, LANE) as unknown as V3;
  const mine = vec3(along(cameraPosition.x as unknown as F, cameraPosition.z as unknown as F), 0, across(cameraPosition.x as unknown as F, cameraPosition.z as unknown as F)) as unknown as V3;
  const q = around(vec3(chance(1).mul(LANE).add(windGone.mul(pace)), 0.5, chance(2).mul(LANE)) as unknown as V3, box, mine).toVar(), s = q.x as unknown as F, c = q.z as unknown as F, bend = snake(s, c).toVar();
  const flat = back(s, c.add(bend) as unknown as F).toVar(), ground = groundAt(flat.x as unknown as F, flat.y as unknown as F).toVar(), hop = sin(time.mul(chance(5).mul(5).add(5)).add(chance(6).mul(6.28))).abs();
  const p = vec3(flat.x, min(ground, 1).max(0.4).add(0.025).add(high.mul(hop.mul(0.5).add(0.5))), flat.y).toVar() as unknown as V3, lean = snake(s.add(0.4) as unknown as F, c).sub(bend).div(0.4), ahead = back(float(1) as unknown as F, lean as unknown as F).mul(windSpeed.mul(0.021).add(0.02));
  const alpha = when(inView(p), () => gathered(s, c).mul(inside(q as unknown as V3, box, mine)).mul(overIce(ground)).mul(smoothstep(1.6, 4.5, length(p.sub(cameraPosition)))).mul(storm.mul(0.1).add(0.6)).mul(hazeAt(p).oneMinus()) as unknown as F);
  return { at: p, run: vec3(ahead.x, 0, ahead.y) as unknown as V3, wide: chance(7).mul(0.022).add(0.02) as unknown as F, colour: white as unknown as V3, alpha: alpha as unknown as F };
};
/** The streams themselves: long soft bands of the finest snow, that bend with the wind and lie on the ice whatever its height. */
function streams(count: number) {
  const PARTS = 22, band = new PlaneGeometry(1, 1, PARTS, 1), g = new InstancedMesh(band, undefined, count), m = new NodeMaterial(); m.transparent = true; m.depthWrite = false; m.fog = false; m.side = 2; const look = varyingProperty('vec4', 'vStream'), thread = varyingProperty('vec2', 'vThread');
  m.vertexNode = Fn(() => {
    const u = positionGeometry.x.add(0.5), v = positionGeometry.y.mul(2), long = chance(3).mul(8).add(6), wide = pow(chance(4), 3).mul(storm.mul(0.2).add(0.05)).add(0.03).toVar(), box = vec3(LANE, 1, LANE) as unknown as V3;
    const mine = vec3(along(cameraPosition.x as unknown as F, cameraPosition.z as unknown as F), 0, across(cameraPosition.x as unknown as F, cameraPosition.z as unknown as F)) as unknown as V3;
    const q = around(vec3(chance(1).mul(LANE).add(windGone.mul(chance(5).mul(0.16).add(0.62))), 0.5, chance(2).mul(LANE)) as unknown as V3, box, mine).toVar(), c = q.z as unknown as F, s = q.x.add(u.sub(0.5).mul(long)).toVar() as unknown as F, bend = snake(s, c).toVar();
    const flat = back(s, c.add(bend) as unknown as F).toVar(), ground = groundAt(flat.x as unknown as F, flat.y as unknown as F).toVar(), p = vec3(flat.x, min(ground, 0.95).max(0.42), flat.y).toVar(), lean = back(float(1) as unknown as F, snake(s.add(0.3) as unknown as F, c).sub(bend).div(0.3) as unknown as F);
    // It turns to the eye, and its lower edge stays on the ice, or the ice would cut it off in a hard line.
    const toEye = cameraPosition.sub(p).toVar(), far = length(toEye).toVar(), side = normalize(cross(vec3(lean.x, 0, lean.y), toEye)).toVar();
    // Where no snow blows the band has no width, and costs nothing.
    const much = gathered(s, c).mul(inside(q as unknown as V3, box, mine)).mul(overIce(ground)).mul(smoothstep(3, 10, far)).toVar(), broad = wide.mul(step(0.002, much)).toVar();
    const lifted = p.add(vec3(0, side.y.abs().mul(broad).add(0.012), 0)).add(side.mul(v).mul(broad)).toVar();
    look.assign(vec4(vec2(v, u), much.mul(storm.mul(0.04).add(0.4)).mul(float(1).sub(wide.mul(1.6))).mul(hazeAt(lifted as unknown as V3).oneMinus()), 0));
    thread.assign(vec2(s.sub(windGone.mul(0.85)).mul(0.09).add(chance(6)), v.mul(wide).mul(0.28).add(chance(7))));
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(lifted, 1)));
  })();
  // A band is often thinner than a point of the screen, and then these run far past its edges.
  m.fragmentNode = Fn(() => { const x = look.x.mul(look.x).oneMinus().max(0).toVar(), u = look.y.mul(look.y.oneMinus()).mul(4).max(0).toVar(), fine = texture(NOISE, thread).r; return vec4(white, look.z.mul(x).mul(x).mul(u).mul(smoothstep(0.3, 0.7, fine)).mul(1.3).clamp(0, 1)); })();
  g.material = m; g.frustumCulled = false; g.renderOrder = 2; return g;
}
/** Diamond dust: on a clear cold day crystals flash here and there, mostly towards the sun. */
const crystals = () => {
  const box = vec3(24, 8, 24) as unknown as V3, middle = cameraPosition.add(vec3(0, 1, 0)) as unknown as V3, p = around(vec3(chance(1), chance(2), chance(3)).mul(box).add(vec3(windWay.x.mul(windGone).mul(0.35), time.mul(-0.22), windWay.y.mul(windGone).mul(0.35))) as unknown as V3, box, middle).toVar(), way = p.sub(cameraPosition).toVar(), far = length(way).toVar();
  const flash = pow(max(sin(time.mul(chance(4).mul(2.4).add(1.2)).add(chance(5).mul(6.28))), 0), 28), sunny = pow(max(dot(way.div(far), toSun as unknown as V3), 0), 3).mul(0.85).add(0.15);
  return { at: p, run: vec3(0, 0, 0) as unknown as V3, wide: chance(6).mul(0.012).add(0.016) as unknown as F, colour: mix(vec3(1, 0.97, 0.9), vec3(0.93, 0.98, 1), chance(7)) as unknown as V3, alpha: flash.mul(sunny).mul(smoothstep(2, 4, far)).mul(inside(p, box, middle)).mul(smoothstep(0.32, 0.08, storm)).mul(2).min(1) as unknown as F };
};

/** All snow in the air: what falls, what the wind drives over the ice, and what glitters. */
export class Snow {
  readonly root = new Group(); private readonly falls: Flecks; private readonly grains: Flecks; private readonly glitter: Flecks; private readonly streams: InstancedMesh; private readonly most: { falls: number; grains: number; streams: number };
  constructor(falls = 60000, low = 26000, bands = 3600) {
    this.most = { falls, grains: low, streams: bands }; this.falls = flecks(falls, 4, falling); this.grains = flecks(low, 3, grains); this.glitter = flecks(1800, 4, crystals); this.streams = streams(bands); this.root.add(this.streams, this.grains, this.falls, this.glitter);
  }
  /** Storm from 0 to 1. A slow graphics card gets fewer of everything, never another kind of picture. */
  set(now: number, quality: number) {
    storm.value = now; const rise = Math.min(1, Math.max(0, (now - 0.04) / 0.96)), low = Math.min(1, now * 2.2 + 0.12);
    this.falls.geometry.instanceCount = Math.max(1, Math.round(this.most.falls * quality * (0.015 + rise ** 1.15 * 0.985))); this.grains.geometry.instanceCount = Math.round(this.most.grains * quality * low); this.streams.count = Math.round(this.most.streams * quality * low); this.glitter.visible = now < 0.32;
  }
}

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
  constructor() {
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
