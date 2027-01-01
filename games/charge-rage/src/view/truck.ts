/** The pickup as it is seen: the model of the 3D Factory in the colours of its driver, snow on its flanks, lamps, and where its wheels press. Its nose points to +z, so its right side is at -x. */
import { Color, Group, MeshStandardMaterial, SpotLight, type Material, type Object3D } from 'three';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, float, mix, normalLocal, positionLocal, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { nearness } from '../../../../arctic-engine/assets/nearness.ts';
import type { Model } from '../../../../arctic-engine/assets/models.ts';
import type { Contact } from '../../../../arctic-engine/land/tracks.ts';
import { PICKUP as SPEC, wheelAt, type Car } from '../../../../arctic-engine/sim/car.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';

type Float = Node<'float'>;
/** Paint and stripes. */
export const LIVERIES = { ember: ['Ember', 0xa30f08, 0x101417], glacier: ['Glacier', 0x0e6f9c, 0xf2f5f6], moss: ['Moss', 0x2f5a34, 0xf0c83c], night: ['Night', 0x15181c, 0xff6a1f] } as const satisfies Record<string, readonly [string, number, number]>;
export type LiveryName = keyof typeof LIVERIES;
export type Shown = Pick<Car, 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll' | 'steer'> & { press: readonly number[] };
const R = SPEC.wheel.radius;
/** The middle of the steering wheel, from the ground under the middle of the truck, how far it leans and how wide it is: as in `vehicle.py`. */
export const STEERING = [0.4, 1.44, 0.37] as const, LEANS = 0.5, RIM = 0.225;

/** Snow that has fallen on the truck since it set off, 0 to 1. */ export const FRESH = uniform(0);
/** Snow lies thin on what looks up and thick on the sills, behind the wheels and on the tail. */
function dusted(m: MeshStandardNodeMaterial, much: number) {
  const p = positionLocal, colour = uniform(m.color), at = (a: Float, b: Float, s: number) => texture(clouds(), vec2(a, b).mul(s)).z, grain = at(p.x.add(p.z) as unknown as Float, p.y.add(p.x.mul(0.3)) as unknown as Float, 0.6).mul(0.55).add(at(p.z.sub(p.x) as unknown as Float, p.y.sub(p.z.mul(0.4)) as unknown as Float, 2.3).mul(0.45));
  const lies = smoothstep(0.95, 0.45, p.y).mul(0.4).add(smoothstep(-2.45, -2.75, p.z).mul(0.22)).add(smoothstep(0.75, 1, normalLocal.y).mul(FRESH.mul(0.5).add(0.15))).mul(much), snow = smoothstep(0.78, 0.5, grain.add(0.42).sub(lies.mul(0.62))) as unknown as Float;
  m.colorNode = mix(colour, vec3(0.8, 0.85, 0.9), snow.mul(0.88)); m.roughnessNode = mix(float(m.roughness), 0.95, snow); return snow;
}

/** How free each point lies, which the model brings: no light from all sides in the bed, under the dashboard or behind a grille. */
function open<M extends MeshStandardNodeMaterial>(m: M): M { m.aoNode = (attribute('color', 'vec4') as unknown as Node<'vec4'>).x; return m; }
/** Parts besides the black plastic that snow clings to. */ const CLINGS: Record<string, number> = { trim: 0.8, steel: 0.6, rim: 0.5, tyre: 0.5 };

export class TruckView {
  readonly root = new Group(); /** What moves with the body; its origin is the ground under the truck at rest. */ readonly body = new Group(); /** The steering wheel. */ readonly steering = new Group(); readonly lamps: SpotLight[] = [];
  /** What presses on the snow now. */ readonly contacts: Contact[] = [0, 1, 2, 3].map(() => ({ kind: 'track', x: 0, y: 0, z: 0, half: 0.14, press: 0 }));
  private readonly wheels: { hub: Group; turns: Object3D }[] = []; private readonly angle = [0, 0, 0, 0]; private readonly paint: MeshPhysicalNodeMaterial; private readonly accent: MeshStandardNodeMaterial; private readonly tail: MeshStandardMaterial; private readonly lamp: MeshStandardMaterial;
  constructor(model: Model) {
    const { root, body } = this, by = new Map<string, Material>(), plain = (m: MeshStandardMaterial, snow: number) => { const n = new MeshStandardNodeMaterial({ color: m.color, metalness: m.metalness, roughness: m.roughness }); if (snow) dusted(n, snow); return open(n); };
    this.paint = new MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.06 }); this.paint.clearcoatNode = dusted(this.paint, 0.9).oneMinus(); this.accent = new MeshStandardNodeMaterial({ roughness: 0.4 }); dusted(this.accent, 0.7); open(this.paint); open(this.accent);
    this.tail = new MeshStandardMaterial({ color: 0x8c0c08, emissive: 0xff1a0a, emissiveIntensity: 0.25, roughness: 0.25 }); this.lamp = new MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d8, emissiveIntensity: 1.6, roughness: 0.2 });
    by.set('paint', this.paint).set('accent', this.accent).set('tail', this.tail).set('lamp', this.lamp).set('screen', Object.assign(new MeshPhysicalNodeMaterial({ color: 0x10191d, roughness: 0.04, metalness: 0, ior: 1.5, transparent: true, opacity: 0.24, depthWrite: false }), { forceSinglePass: true }));
    const part = (name: string) => { const o = model.scene.getObjectByName(name); if (!o) throw new Error(`The truck has no ${name}`); return nearness(o, (m) => { const was = m.material as MeshStandardMaterial; if (!by.has(was.name)) by.set(was.name, plain(was, CLINGS[was.name] ?? 0)); m.material = by.get(was.name)!; m.castShadow = was.name !== 'lamp' && was.name !== 'screen'; m.receiveShadow = true; }); };
    root.rotation.order = 'YXZ'; body.position.y = -SPEC.high; this.steering.rotation.order = 'YXZ'; this.steering.add(part('steering')); this.steering.position.set(...STEERING); this.steering.rotation.x = LEANS; body.add(part('body'), this.steering); root.add(body);
    for (let n = 0; n < 4; n++) { const hub = new Group(), turns = part('wheel'); hub.add(turns); root.add(hub); this.wheels.push({ hub, turns }); }
    for (const s of [-1, 1]) { const l = new SpotLight(0xfff0d6, 0, 120, 0.5, 0.7, 1.4); l.position.set(s * 0.6, 1.0 - SPEC.high, 2.6); l.target.position.set(s * 1.4, -1.6, 24); root.add(l, l.target); this.lamps.push(l); }
  }
  wear(name: LiveryName) { const [, paint, accent] = LIVERIES[name]; this.paint.color.copy(new Color(paint)); this.accent.color.copy(new Color(accent)); }
  /** `lights`: how much the lamps are needed, 0 to 1. */
  update(at: Shown, car: Car, seconds: number, brakes: boolean, lights: number) {
    const { root } = this; root.position.set(at.x, at.y, at.z); root.rotation.set(-at.pitch, at.yaw, at.roll);
    this.tail.emissiveIntensity = brakes ? 3.5 : 0.25 + lights * 0.6; this.lamp.emissiveIntensity = 0.9 + lights * 2; for (const l of this.lamps) l.intensity = lights * 260;
    this.steering.rotation.z = at.steer * 2.2;
    this.wheels.forEach(({ hub, turns }, n) => {
      const left = n % 2 === 0, fore = n < 2, c = car.wheels[n]!; this.angle[n] = (this.angle[n]! + c.spin * seconds) % (Math.PI * 2);
      hub.position.set((left ? 1 : -1) * SPEC.side, -SPEC.high + R + at.press[n]!, fore ? SPEC.front : -SPEC.rear); hub.rotation.y = fore ? -at.steer : 0; turns.rotation.x = this.angle[n]!;
      const p = wheelAt(SPEC, { ...car, x: at.x, y: at.y, z: at.z, yaw: at.yaw }, n), k = this.contacts[n]!; k.x = p.x; k.z = p.z; k.y = at.y - SPEC.high; k.press = Math.min(1, c.load / 7000);
    });
  }
}
