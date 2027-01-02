/** The pickup as it is seen: the model of the 3D Factory in the colours of its driver, snow on its flanks, lamps, and where its wheels press. Its nose points to +z, so its right side is at -x. */
import { Color, Group, MeshStandardMaterial, SpotLight, type Material, type Object3D } from 'three';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, float, mix, normalLocal, positionLocal, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { FORMS, nearness, type Form } from '../../../../arctic-engine/assets/nearness.ts';
import type { Model } from '../../../../arctic-engine/assets/models.ts';
import type { Contact } from '../../../../arctic-engine/land/tracks.ts';
import { PICKUP as SPEC, wheelAt, type Car } from '../../../../arctic-engine/sim/car.ts';
import { clouds } from '../../../../arctic-engine/tsl/clouds.ts';
import { bodySnow, wheelSnow, PAINT_FINISH, BODY_SNOW_MASK } from './truck-weathering.ts';
import { lampOutput, DRL_REGION } from './truck-optics.ts';

type Float = Node<'float'>;
/** Paint and stripes. */
export const LIVERIES = { ember: ['Ember', 0xa30f08, 0x101417], glacier: ['Glacier', 0x0e6f9c, 0xf2f5f6], moss: ['Moss', 0x2f5a34, 0xf0c83c], night: ['Night', 0x15181c, 0xff6a1f] } as const satisfies Record<string, readonly [string, number, number]>;
export type LiveryName = keyof typeof LIVERIES;
export type Shown = Pick<Car, 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll' | 'steer'> & { press: readonly number[] };
const R = SPEC.wheel.radius;
/** Preserve fine panel and tyre geometry for nearby inspection; normal driving retains existing LOD tolerances. */
const PICKUP_FORMS: readonly Form[] = [{ from: 0, off: 0 }, { from: 6, off: FORMS[0]!.off }, ...FORMS.slice(1)];
/** The middle of the steering wheel, from the ground under the middle of the truck, how far it leans and how wide it is: as in `vehicle.py`. */
export const STEERING = [0.4, 1.44, 0.37] as const, LEANS = 0.5, RIM = 0.225;

/** Snow that has fallen on the truck since it set off, 0 to 1. */ export const FRESH = uniform(0);
/** Stable local-space variation shared by the body and rotating wheel surfaces. */
function grainAt(p: typeof positionLocal) {
  const at = (a: Float, b: Float, scale: number) => texture(clouds(), vec2(a, b).mul(scale)).z;
  return at(p.x.add(p.z) as unknown as Float, p.y.add(p.x.mul(0.3)) as unknown as Float, 0.6).mul(0.55).add(at(p.z.sub(p.x) as unknown as Float, p.y.sub(p.z.mul(0.4)) as unknown as Float, 2.3).mul(0.45));
}

/** All smoothstep edges ascend: reversed edges have undefined shader behaviour. */
function coat(m: MeshStandardNodeMaterial, snow: Float) {
  m.colorNode = mix(uniform(m.color), vec3(0.8, 0.85, 0.9), snow.mul(0.88));
  m.roughnessNode = mix(float(m.roughness), 0.95, snow);
  m.metalnessNode = mix(float(m.metalness), 0, snow);
  return snow;
}

/** Lower sills and rear splash zone, with a thin upward-facing snowfall layer. */
function dusted(m: MeshStandardNodeMaterial, much: number) {
  const p = positionLocal, grain = grainAt(p);
  const mask = BODY_SNOW_MASK;
  const lies = smoothstep(0.45, 0.95, p.y).oneMinus().mul(mask.sill)
    .add(smoothstep(-2.75, -2.45, p.z).oneMinus().mul(mask.rear))
    .add(smoothstep(0.75, 1, normalLocal.y).mul(FRESH.mul(mask.fresh).add(mask.settled))).mul(much);
  // Grain alone must not create snow where no accumulation is possible.
  const patch = smoothstep(0.50, 0.78, grain.add(0.42).sub(lies.mul(0.62))).oneMinus();
  const snow = patch.mul(smoothstep(0, mask.fullCoverage, lies)) as unknown as Float;
  return coat(m, snow);
}

/** A rotating wheel has its origin at the axle, not the ground under the body.
 * Keep the hub and spokes readable; snow collects on tread and the outer rim lip.
 */
function dustedWheel(m: MeshStandardNodeMaterial, profile: NonNullable<ReturnType<typeof wheelSnow>>) {
  const p = positionLocal, radial = p.y.mul(p.y).add(p.z.mul(p.z)).sqrt().div(R);
  const edge = smoothstep(profile.start, profile.full, radial);
  const patch = smoothstep(0.30, 0.65, grainAt(p)).oneMinus();
  const snow = edge.mul(patch).mul(profile.amount).mul(FRESH.mul(0.35).add(0.65)) as unknown as Float;
  return coat(m, snow);
}

/** How free each point lies, which the model brings: no light from all sides in the bed, under the dashboard or behind a grille. */
function open<M extends MeshStandardNodeMaterial>(m: M): M { m.aoNode = (attribute('color', 'vec4') as unknown as Node<'vec4'>).x; return m; }

export class TruckView {
  readonly root = new Group(); /** What moves with the body; its origin is the ground under the truck at rest. */ readonly body = new Group(); /** The steering wheel. */ readonly steering = new Group(); readonly lamps: SpotLight[] = [];
  /** What presses on the snow now. */ readonly contacts: Contact[] = [0, 1, 2, 3].map(() => ({ kind: 'track', x: 0, y: 0, z: 0, half: 0.14, press: 0 }));
  private readonly wheels: { hub: Group; turns: Object3D }[] = []; private readonly angle = [0, 0, 0, 0]; private readonly paint: MeshPhysicalNodeMaterial; private readonly accent: MeshStandardNodeMaterial; private readonly tail: MeshStandardMaterial; private readonly lamp: MeshPhysicalNodeMaterial;
  private readonly projectorOutput = uniform(lampOutput(0).projector); private readonly drlOutput = uniform(lampOutput(0).drl);
  constructor(model: Model) {
    const { root, body } = this, by = new Map<string, Material>(), byWheel = new Map<string, Material>();
    const plain = (m: MeshStandardMaterial, wheel: boolean) => {
      const n = new MeshStandardNodeMaterial({ color: m.color, metalness: m.metalness, roughness: m.roughness });
      if (wheel) { const profile = wheelSnow(m.name); if (profile) dustedWheel(n, profile); }
      else { const amount = bodySnow(m.name); if (amount) dusted(n, amount); }
      return open(n);
    };
    this.paint = new MeshPhysicalNodeMaterial({ metalness: 0, roughness: PAINT_FINISH.baseRoughness, clearcoat: PAINT_FINISH.clearcoat, clearcoatRoughness: PAINT_FINISH.clearcoatRoughness });
    const paintSnow = dusted(this.paint, 0.9);
    this.paint.clearcoatNode = paintSnow.oneMinus().mul(PAINT_FINISH.clearcoat);
    this.paint.clearcoatRoughnessNode = mix(float(PAINT_FINISH.clearcoatRoughness), PAINT_FINISH.contaminatedRoughness, paintSnow);
    this.accent = new MeshStandardNodeMaterial({ roughness: 0.4 }); dusted(this.accent, 0.7); open(this.paint); open(this.accent);
    this.tail = new MeshStandardMaterial({ color: 0x8c0c08, emissive: 0xff1a0a, emissiveIntensity: 0.25, roughness: 0.25 }); this.lamp = new MeshPhysicalNodeMaterial({ color: 0xe9e9e3, emissive: 0xfff1d8, emissiveIntensity: 1, roughness: 0.24, clearcoat: 0.35, clearcoatRoughness: 0.08 });
    // The existing GLB groups the emitter cups, DRL brackets and auxiliary lamps
    // under one material. Its paired front brackets sit forward of the cups.
    // Keep the region in mesh-local metres so the separation follows the body.
    const p = positionLocal, drl = smoothstep(DRL_REGION.x[0], DRL_REGION.x[1], p.x.abs())
      .mul(smoothstep(DRL_REGION.yLow[0], DRL_REGION.yLow[1], p.y))
      .mul(smoothstep(DRL_REGION.yHigh[0], DRL_REGION.yHigh[1], p.y).oneMinus())
      .mul(smoothstep(DRL_REGION.z[0], DRL_REGION.z[1], p.z));
    this.lamp.emissiveNode = uniform(this.lamp.emissive).mul(mix(this.projectorOutput, this.drlOutput, drl));
    // Amber marker optics retain the source's warm hue and a restrained glow.
    // The red lens remains reflective; only the designated tail emitters brake.
    by.set('amber', new MeshPhysicalNodeMaterial({ color: 0xe6a13a, emissive: 0xff960f, emissiveIntensity: 0.18, roughness: 0.26, clearcoat: 0.55, clearcoatRoughness: 0.08 }));
    by.set('lens', new MeshPhysicalNodeMaterial({ color: 0x8c1418, roughness: 0.16, clearcoat: 0.65, clearcoatRoughness: 0.07 }));
    by.set('paint', this.paint).set('accent', this.accent).set('tail', this.tail).set('lamp', this.lamp).set('screen', Object.assign(new MeshPhysicalNodeMaterial({ color: 0x10191d, roughness: 0.04, metalness: 0, ior: 1.5, transparent: true, opacity: 0.24, depthWrite: false }), { forceSinglePass: true }));
    const part = (name: string) => { const o = model.scene.getObjectByName(name); if (!o) throw new Error(`The truck has no ${name}`); return nearness(o, (m) => { const was = m.material as MeshStandardMaterial; const wheel = name === 'wheel', materials = wheel ? byWheel : by; if (!materials.has(was.name)) materials.set(was.name, plain(was, wheel)); m.material = materials.get(was.name)!; m.castShadow = was.name !== 'lamp' && was.name !== 'screen'; m.receiveShadow = true; }, PICKUP_FORMS); };
    root.rotation.order = 'YXZ'; body.position.y = -SPEC.high; this.steering.rotation.order = 'YXZ'; this.steering.add(part('steering')); this.steering.position.set(...STEERING); this.steering.rotation.x = LEANS; body.add(part('body'), this.steering); root.add(body);
    for (let n = 0; n < 4; n++) { const hub = new Group(), turns = part('wheel'); hub.add(turns); root.add(hub); this.wheels.push({ hub, turns }); }
    for (const s of [-1, 1]) { const l = new SpotLight(0xfff0d6, 0, 120, 0.5, 0.7, 1.4); l.position.set(s * 0.6, 1.0 - SPEC.high, 2.6); l.target.position.set(s * 1.4, -1.6, 24); root.add(l, l.target); this.lamps.push(l); }
  }
  wear(name: LiveryName) { const [, paint, accent] = LIVERIES[name]; this.paint.color.copy(new Color(paint)); this.accent.color.copy(new Color(accent)); }
  /** `lights`: how much the lamps are needed, 0 to 1. */
  update(at: Shown, car: Car, seconds: number, brakes: boolean, lights: number) {
    const { root } = this; root.position.set(at.x, at.y, at.z); root.rotation.set(-at.pitch, at.yaw, at.roll);
    this.tail.emissiveIntensity = brakes ? 3.5 : 0.25 + lights * 0.6; const output = lampOutput(lights); this.projectorOutput.value = output.projector; this.drlOutput.value = output.drl; for (const l of this.lamps) l.intensity = lights * 260;
    this.steering.rotation.z = at.steer * 2.2;
    this.wheels.forEach(({ hub, turns }, n) => {
      const left = n % 2 === 0, fore = n < 2, c = car.wheels[n]!; this.angle[n] = (this.angle[n]! + c.spin * seconds) % (Math.PI * 2);
      hub.position.set((left ? 1 : -1) * SPEC.side, -SPEC.high + R + at.press[n]!, fore ? SPEC.front : -SPEC.rear); hub.rotation.y = fore ? -at.steer : 0; turns.rotation.x = this.angle[n]!;
      const p = wheelAt(SPEC, { ...car, x: at.x, y: at.y, z: at.z, yaw: at.yaw }, n), k = this.contacts[n]!; k.x = p.x; k.z = p.z; k.y = at.y - SPEC.high; k.press = Math.min(1, c.load / 7000);
    });
  }
}
