/** The rally car as it is seen: the model of the 3D Factory (`3d-factory/producer/rally_car.py`) in the colours of its team, dirt and snow on it, its lamps, and where its wheels press. Its nose points to +z, so its right side is at -x. */
import { BufferAttribute, CanvasTexture, type BufferGeometry, type LOD, Color, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SpotLight, SRGBColorSpace, Vector3, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { fwidth, abs, attribute, materialColor, materialEmissive, normalGeometry, positionGeometry, varying, cos, cross, dot, Fn, float, max, mix, normalLocal, positionLocal, sign, sin, smoothstep, texture, transformNormalToView, uniform, vec2, vec3 } from 'three/tsl';
import type { Model } from '../../../../arctic-engine/assets/models.ts';
import { FORMS, nearness, type Form } from '../../../../arctic-engine/assets/nearness.ts';
import type { Contact } from '../../../../arctic-engine/land/tracks.ts';
import { RALLY_CAR, wheelAt, type Car } from '../../../../arctic-engine/sim/car.ts';
import { Dents } from './dents.ts';
import { Hair } from './hair.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';

type Vec3 = Node<'vec3'>; type Float = Node<'float'>;
const SPEC = RALLY_CAR, { radius: R } = SPEC.wheel, WHITE = new Color(0xe8ecee), SIGNAL = new Color(0xd2380f), INK = new Color(0x0d3348);
/** The ghost shows less: it is pale, and never close for long. */
const GHOSTLY: readonly Form[] = [{ from: 0, off: 0.006 }, { from: 20, off: 0.02 }];

/** The steering wheel: its middle, and the way its axis points, as the 3D Factory has them (`STEER` and `LEAN`). It turns this much more than the front wheels, and no further than the arms can follow. */
export const WHEEL = { at: [0.34, 0.93, 0.27], axis: [0, -Math.sin(0.45), Math.cos(0.45)], more: 2.4, most: 1.2 } as const;
/** Lamps and handles stay round for who stands beside the car; further away, as all things. */
const CLOSE: readonly Form[] = [{ from: 0, off: 0.0005 }, { from: 4, off: 0.002 }, ...FORMS.slice(1)];
/** Nobody needs to see paws from further away, in metres. */
const PAWS: readonly Form[] = [{ from: 0, off: 0.0005 }, { from: 4, off: 0.002 }, { from: 9, off: 0.006 }], GONE = 32;

/** Black or white letters on a field of their own colour. */
function plate(text: string, ink: string, ground: string, w = 256, h = 256, round = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!; x.fillStyle = ground; if (round) { x.beginPath(); x.arc(w / 2, h / 2, w / 2 - 4, 0, 7); x.fill(); } else x.fillRect(0, 0, w, h);
  x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${h * 0.68}px "Arial Narrow", "Segoe UI", sans-serif`; x.fillText(text, w / 2, h * 0.54, w * 0.86); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

/** What sticks to the cars: snow, and on gravel its dust. */
const CAKE = uniform(new Vector3(0.8, 0.85, 0.9));
export const sticks = (colour: readonly [number, number, number] | null) => { const [r, g, b] = colour ?? [0.8, 0.85, 0.9]; CAKE.value.set(r, g, b); };
/** Grey film of the road and snow that sticks: low on the flanks, behind the wheels, on the tail, and a little on what looks up. */
const dusty = (base: Vec3, much: number) => {
  const p = positionLocal, at = (a: Float, b: Float, s: number) => texture(clouds(), vec2(a, b).mul(s)).z, grain = at(p.x.add(p.z) as unknown as Float, p.y.add(p.x.mul(0.3)) as unknown as Float, 0.8).mul(0.55).add(at(p.z.sub(p.x) as unknown as Float, p.y.sub(p.z.mul(0.4)) as unknown as Float, 2.9).mul(0.45)) as unknown as Float;
  const low = smoothstep(0.72, 0.22, p.y), behind = max(smoothstep(0.42, 0.06, abs(p.z.sub(0.72))), smoothstep(0.34, 0.06, abs(p.z.add(1.78)))).mul(smoothstep(0.85, 0.3, p.y)), tail = smoothstep(-1.72, -1.9, p.z).mul(smoothstep(1.15, 0.3, p.y)), up = smoothstep(0.7, 1, normalLocal.y);
  const lies = max(low.mul(0.4).add(behind.mul(0.16)), tail.mul(0.46)).add(up.mul(0.14)).min(0.5).mul(much), film = smoothstep(0.1, 0.9, lies.add(grain.mul(0.5)).sub(0.25)).mul(0.42), snow = smoothstep(0.78, 0.56, grain.add(0.42).sub(lies.mul(0.66))) as unknown as Float;
  return { colour: mix(mix(base, vec3(0.3, 0.3, 0.29), film), CAKE, snow.mul(0.88)) as unknown as Vec3, snow, film: film as unknown as Float };
};
/** The colours of the team: a dark sill that runs from wheel to wheel, an orange sweep that rises to the tail, two stripes over the bonnet, one over the roof, and the number on the doors. */
const livery = (seven: CanvasTexture) => Fn(() => {
  const p = positionLocal, x = abs(p.x), { y, z } = p, over = (v: Float, edge: number | Float) => smoothstep(float(edge as number).sub(0.002), float(edge as number).add(0.002), v) as unknown as Float, rgb = (c: Color) => vec3(c.r, c.g, c.b), rise = float(0.56).add(z.negate().add(0.5).max(0).mul(0.085)) as unknown as Float;
  const all = rgb(WHITE).toVar(), tail = over(z.negate() as unknown as Float, 1.84), high = over(y, 1.3), bonnet = over(z, 0.7).mul(over(y, 0.7));
  const sweep = over(y, rise.sub(0.17) as unknown as Float).mul(over(y, rise).oneMinus()).mul(bonnet.oneMinus()), under = over(y, rise.sub(0.15) as unknown as Float).oneMinus().mul(over(z, 1.24).oneMinus());
  all.assign(mix(all, rgb(INK), max(under, over(y, 0.34).oneMinus()))); all.assign(mix(all, rgb(SIGNAL), sweep)); all.assign(mix(all, rgb(SIGNAL), bonnet.mul(over(x, 0.15)).mul(over(x, 0.29).oneMinus())));
  all.assign(mix(all, mix(rgb(INK), rgb(WHITE), over(y, 0.52)), tail)); all.assign(mix(all, mix(mix(rgb(WHITE), rgb(INK), over(z, 0)), rgb(SIGNAL), over(x, 0.13).oneMinus()), high));
  const on = texture(seven, vec2(z.sub(0.1).mul(sign(p.x)).negate().div(0.4).add(0.5), y.sub(0.665).div(0.4).add(0.5)).clamp(0, 1)); return mix(all, on.rgb, on.a.mul(over(x, 0.7)).mul(over(y, 0.88).oneMinus()));
})();
/** How brightly the lamps shine: by day one sees the reflector in them. */
const GLOW = uniform(1);

/** What the file packs into small integers, as plain numbers in the metres of the car; and nothing is left to do for its nodes. */
export function unpacked(o: Object3D) {
  o.updateWorldMatrix(true, true);
  o.traverse((m) => {
    if (!(m instanceof Mesh)) return; const g = m.geometry, plain = (name: string, size: number) => { const a = g.getAttribute(name), to = new Float32Array(a.count * size); for (let n = 0; n < a.count; n++) for (let k = 0; k < size; k++) to[n * size + k] = a.getComponent(n, k); g.setAttribute(name, new BufferAttribute(to, size)); };
    plain('position', 3); plain('normal', 3); g.applyMatrix4(m.matrixWorld);
  });
  o.traverse((m) => { m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.setScalar(1); m.updateMatrix(); }); return o;
}

interface Kit { /** With the driver in it. */ body: Object3D; empty: Object3D; wheel: Object3D; steering: Object3D; hair: Hair; dents: Dents; /** How far the steering wheel is turned. */ turned: { value: number }; looks: Map<string, Material>; tail: MeshStandardNodeMaterial }
const kits = new WeakMap<Model, Kit>();
/** What all cars of one model share. */
function kitOf(model: Model): Kit {
  const had = kits.get(model); if (had) return had; const part = (name: string) => { const o = model.scene.getObjectByName(name); if (!o) throw new Error(`The car has no ${name}`); o.removeFromParent(); return unpacked(o); };
  const dents = new Dents(), flat = positionGeometry as unknown as Vec3, rest = varying(positionGeometry) as unknown as Vec3, straight = varying(normalGeometry) as unknown as Vec3;
  // What is inside the cabin stays as it is.
  const shell = (p: Vec3) => smoothstep(0.66, 0.76, max(abs(p.x), abs(p.z.add(0.2)).sub(0.55), p.y.sub(0.62))) as unknown as Float, dented = (m: MeshStandardNodeMaterial, inner = false) => { m.positionNode = dents.moved(flat, inner ? shell(flat) : undefined); m.normalNode = transformNormalToView(dents.facing(rest, straight.normalize() as unknown as Vec3, inner ? shell(rest) : undefined)).normalize(); };
  const own = attribute('color', 'vec4') as unknown as Node<'vec4'>, feel = attribute('uv', 'vec2') as unknown as Node<'vec2'>;
  // Paint under clear lacquer. Red, green and blue of its points say how deep they lie in a shut line.
  const paint = new MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.06 }), a = dusty(livery(plate('7', '#0d3348', '#f5f7f8')) as unknown as Vec3, 1), seam = own.x.mul(0.88).add(0.12); paint.name = 'Car paint';
  // Scratches go through the paint to its light grey primer, and in their middle to the metal.
  const marks = dents.scratched(rest, fwidth(rest).length().mul(0.7).max(1e-5) as unknown as Float).toVar(), bare = marks.x as unknown as Float, metal = marks.y as unknown as Float; dented(paint);
  paint.colorNode = mix(mix(a.colour, vec3(0.36, 0.355, 0.34), bare), vec3(0.42, 0.43, 0.45), metal).mul(seam); paint.roughnessNode = mix(0.9, mix(mix(0.34, 0.7, a.film.max(bare)).sub(metal.mul(0.28)), 0.95, a.snow), own.x); paint.metalnessNode = metal.mul(a.snow.oneMinus()).mul(0.85); paint.clearcoatNode = a.snow.oneMinus().mul(bare.oneMinus()).mul(a.film.oneMinus()).mul(own.x); paint.aoNode = own.w;
  const parts = new MeshStandardNodeMaterial({ roughness: 0.3 }), at = positionLocal, out = smoothstep(0.6, 0.72, max(abs(at.x), abs(at.z.add(0.2)).sub(0.1), abs(at.y.sub(0.9)).add(0.2))) as unknown as Float, outside = dusty(own.xyz as unknown as Vec3, 0.8), b = { colour: mix(own.xyz, outside.colour, out), snow: outside.snow.mul(out) }; parts.name = 'Car parts'; parts.colorNode = b.colour; parts.roughnessNode = mix(feel.x, 0.95, b.snow); parts.metalnessNode = feel.y.mul(b.snow.oneMinus()); parts.aoNode = own.w; dented(parts, true);
  // Wheels turn, so what sticks to them has no place on the car.
  const wheel = new MeshStandardNodeMaterial({ roughness: 0.5 }), p = positionLocal, cake = smoothstep(0.42, 0.3, texture(clouds(), vec2(p.y.add(p.x), p.z).mul(1.7)).z).mul(0.45) as unknown as Float; wheel.name = 'Car wheels'; wheel.colorNode = mix(own.xyz, CAKE.mul(0.95), cake); wheel.roughnessNode = mix(feel.x, 0.95, cake); wheel.metalnessNode = feel.y.mul(cake.oneMinus()); wheel.aoNode = own.w;
  // The arms go with the steering wheel: wholly at the paws, not at all at the shoulders.
  const steering = new MeshStandardNodeMaterial({ roughness: 0.6 }), turned = uniform(0), axis = vec3(...WHEEL.axis), middle = vec3(...WHEEL.at), spin = (v: Vec3) => { const c = cos(turned), s = sin(turned); return v.mul(c).add(cross(axis, v).mul(s)).add(axis.mul(dot(axis, v)).mul(c.oneMinus())) as unknown as Vec3; }; steering.name = 'Car steering';
  const bent = (p: Vec3) => mix(p, spin(p.sub(middle) as unknown as Vec3).add(middle), feel.y) as unknown as Vec3, facing = (n: Vec3) => mix(n, spin(n), feel.y) as unknown as Vec3;
  // Where its hair is too short for layers, as on the forehead and the muzzle, strands a little lighter and darker than each other still show it.
  const strand = texture(clouds(), vec2(rest.x.mul(1.3).add(rest.y).mul(17), rest.z.mul(5).sub(rest.y))).z.mul(0.6).add(texture(clouds(), vec2(rest.y.sub(rest.x.mul(1.3)).mul(41), rest.z.mul(13))).z.mul(0.4)), furred = smoothstep(0.25, 0.5, own.y).mul(smoothstep(0.24, 0.12, own.x.sub(own.z)));
  steering.colorNode = own.xyz.mul(mix(1, smoothstep(0.25, 0.75, strand).mul(0.42).add(0.72), furred)); steering.roughnessNode = feel.x; steering.aoNode = own.w; steering.positionNode = bent(positionLocal as unknown as Vec3); steering.normalNode = transformNormalToView(facing(normalLocal as unknown as Vec3)).normalize();
  // The panes of the lamps are clear, those of the cabin dark.
  const glass = Object.assign(new MeshPhysicalNodeMaterial({ color: 0x0b1215, roughness: 0.03, metalness: 0, ior: 1.52, transparent: true, opacity: 0.46, depthWrite: false }), { forceSinglePass: true }); glass.name = 'Car glass'; const dead = dents.dead(rest), whole = dead.oneMinus(); glass.opacityNode = mix(0.46, 0.14, smoothstep(1.5, 1.6, rest.z)).mul(whole); dented(glass);
  const lamp = new MeshStandardNodeMaterial({ roughness: 0.14, metalness: 0.5 }); lamp.name = 'Car lamps'; lamp.colorNode = mix(own.xyz, vec3(0.03), dead); lamp.roughnessNode = mix(0.14, 0.8, dead); lamp.emissiveNode = vec3(1, 0.87, 0.68).mul(GLOW.mul(GLOW)).mul(0.45).mul(whole); dented(lamp); const tail = new MeshStandardNodeMaterial({ color: 0x8c0c08, emissive: 0xff1a0a, emissiveIntensity: 0.25, roughness: 0.25 }); tail.emissiveNode = materialEmissive.mul(whole); tail.colorNode = mix(materialColor, vec3(0.03, 0.004, 0.003), dead); dented(tail);
  const empty = part('body'), body = empty.clone(true), driver = part('driver'), shape = (o: Object3D) => { let g: Mesh['geometry'] | null = null; o.traverse((m) => { if (m instanceof Mesh && (m.material as Material).name === 'parts') g = m.geometry; }); return g! as Mesh['geometry']; }, both = mergeGeometries([shape(empty), shape(driver)]);
  // The driver is one shape with the rest of the parts, so that it costs no draw.
  body.traverse((m) => { if (m instanceof Mesh && (m.material as Material).name === 'parts') m.geometry = both; });
  const arms = part('steering'), kit = { body, empty, wheel: part('wheel'), steering: arms, hair: new Hair(shape(arms), bent, facing), dents, turned, looks: new Map<string, Material>([['paint', paint], ['parts', parts], ['wheel', wheel], ['steering', steering], ['glass', glass], ['lamp', lamp], ['tail', tail]]), tail }; kits.set(model, kit); return kit;
}

/** How the car lies now, smoothed between two steps of the rules. */
export type Shown = Pick<Car, 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll' | 'steer'> & { press: readonly number[] };
export class CarView {
  readonly root = new Group(); private readonly body = new Group(); private readonly wheels: { root: Group; turns: Group }[] = []; private readonly angle = [0, 0, 0, 0]; readonly lamps: SpotLight[] = [];
  /** What presses on the snow now. */ readonly contacts: Contact[] = [0, 1, 2, 3].map(() => ({ kind: 'track', x: 0, y: 0, z: 0, half: 0.1, press: 0 }));
  private readonly tail: MeshStandardNodeMaterial; private pale: MeshStandardNodeMaterial | null = null; private turned: { value: number } | null = null; private readonly dents: Dents | null = null; private readonly fine: { mesh: Mesh; few: BufferGeometry; all: BufferGeometry }[] = []; private time = 0;
  /** How clearly a ghost is seen, 0 to 1. */ set clear(v: number) { if (this.pale) { this.pale.opacity = 0.42 * v; this.root.visible = v > 0.02; } }
  /** `ghost`: one pale colour that can be seen through, without lamps or shadows. */
  constructor(model: Model, ghost = false) {
    const kit = kitOf(model), { root, body } = this, pale = ghost ? this.pale = new MeshStandardNodeMaterial({ color: 0x9fd4ee, emissive: 0x2c5f7c, roughness: 0.4, transparent: true, opacity: 0.4 }) : null; if (pale) pale.name = 'Ghost';
    this.tail = kit.tail; root.add(body); root.rotation.order = 'YXZ'; body.position.y = -SPEC.high;
    // Each form has its own list of the source, so a ghost gets its own copy of the nodes, which shares the shapes.
    const show = (o: Object3D, turning: boolean) => {
      const lod = nearness(o, (m) => { const { name } = m.material as Material; m.material = pale ?? kit.looks.get(turning && name === 'parts' ? 'wheel' : name)!; m.castShadow = !pale && name !== 'glass' && name !== 'lamp'; m.receiveShadow = !pale; }, pale ? GHOSTLY : CLOSE);
      if (pale) lod.getObjectByName('shadow')?.removeFromParent(); return lod;
    }, source = pale ? { body: kit.empty.clone(true), wheel: kit.wheel.clone(true) } : kit;
    if (pale) { const inner: Object3D[] = []; source.body.traverse((m) => { if (m instanceof Mesh && ['glass', 'lamp', 'tail'].includes((m.material as Material).name)) inner.push(m); }); for (const m of inner) m.removeFromParent(); }
    const seen = show(source.body, false); body.add(seen);
    for (let n = 0; n < 4; n++) { const hub = new Group(), turns = new Group(), side = new Group(); side.add(show(source.wheel, true)); side.rotation.y = n % 2 ? Math.PI : 0; turns.add(side); hub.add(turns); root.add(hub); this.wheels.push({ root: hub, turns }); }
    if (pale) return;
    // A dent needs the points that a smooth door can do without.
    this.dents = kit.dents; let all: BufferGeometry | null = null; source.body.traverse((m) => { if (m instanceof Mesh && (m.material as Material).name === 'paint') all = m.geometry as BufferGeometry; }); for (const { object } of (seen as LOD).levels.slice(0, 2)) object.traverse((m) => { if (m instanceof Mesh && m.material === kit.looks.get('paint')) this.fine.push({ mesh: m, few: m.geometry as BufferGeometry, all: all! }); });
    const arms = nearness(kit.steering, (m) => { m.material = kit.looks.get('steering')!; m.castShadow = false; m.receiveShadow = true; }, PAWS); arms.getObjectByName('shadow')?.removeFromParent(); arms.addLevel(new Group(), GONE); body.add(arms, kit.hair.near()); this.turned = kit.turned;
    const sign = new Mesh(new PlaneGeometry(0.5, 0.11), new MeshStandardMaterial({ map: plate('BEAR 7', '#0d3348', '#f5f7f8', 512, 128, false), roughness: 0.5 })); sign.position.set(0, 0.655, -1.888); sign.rotation.y = Math.PI; sign.receiveShadow = true; body.add(sign);
    for (const s of [-1, 1]) { const l = new SpotLight(0xfff0d6, 0, 150, 0.42, 0.7, 1.4); l.position.set(s * 0.4, 0.9 - SPEC.high, 1.9); l.target.position.set(s * 1.2, -1.2, 26); root.add(l, l.target); this.lamps.push(l); }
  }
  /** What the car ran into, or that it came down on its body: what that leaves on it. */
  struck(blow: { hard: number; x: number; z: number } | null, car: Car) {
    const { dents } = this; if (!dents) return; if (blow) { const s = Math.sin(car.yaw), c = Math.cos(car.yaw), dx = blow.x - car.x, dz = blow.z - car.z; dents.hit(dx * c - dz * s, dx * s + dz * c, blow.hard); } else dents.fell(car.bang, Math.cos(car.roll) * Math.cos(car.pitch) < 0); this.mend(dents.any);
  }
  /** The points that dents need, or the few that do without. */
  private mend(more: boolean) { for (const f of this.fine) f.mesh.geometry = more ? f.all : f.few; }
  /** `lights`: how much the lamps are needed, 0 to 1. */
  update(at: Shown, car: Car, seconds: number, brakes: boolean, lights: number) {
    const { root } = this; root.position.set(at.x, at.y, at.z); root.rotation.set(-at.pitch, at.yaw, at.roll);
    if (this.turned) this.turned.value = Math.max(-WHEEL.most, Math.min(WHEEL.most, at.steer * WHEEL.more));
    if (!this.pale) this.tail.emissiveIntensity = brakes ? 3.5 : 0.25 + lights * 0.6; if (!this.pale) GLOW.value = 0.5 + lights * 3; const { dents } = this; if (dents) { if (!car.harm.body && dents.any) { dents.clear(); this.mend(false); } dents.shake(this.time += seconds, Math.hypot(car.vx, car.vz)); } for (const l of this.lamps) l.intensity = lights * 230 * (0.5 + 0.5 * (dents?.shine ?? 1));
    this.wheels.forEach((w, n) => {
      const left = n % 2 === 0, fore = n < 2, c = car.wheels[n]!; this.angle[n] = (this.angle[n]! + c.spin * seconds) % (Math.PI * 2);
      w.root.position.set((left ? 1 : -1) * SPEC.side, -SPEC.high + R + at.press[n]!, fore ? SPEC.front : -SPEC.rear); w.root.rotation.y = fore ? -at.steer : 0; w.turns.rotation.x = this.angle[n]!;
      const p = wheelAt(SPEC, { ...car, x: at.x, y: at.y, z: at.z, yaw: at.yaw }, n), k = this.contacts[n]!; k.x = p.x; k.z = p.z; k.y = at.y - SPEC.high; k.press = Math.min(1, c.load / 4200);
    });
  }
}
