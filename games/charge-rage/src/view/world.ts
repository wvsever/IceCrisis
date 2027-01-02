/** The yard as it is seen: light, sky, snow, the fjord around it, and what the truck does to the snow. */
import { Box3, DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, PointLight, Scene, SphereGeometry, SpotLight, Vector3, type PerspectiveCamera } from 'three';
import { max, smoothstep } from 'three/tsl';
import type { Node, WebGPURenderer } from 'three/webgpu';
import type { Model } from '../../../../arctic-engine/assets/models.ts';
import { finished, hazed } from '../../../../arctic-engine/client/finish.ts';
import { hazeAt } from '../../../../arctic-engine/client/finish.ts';
import { around, setWeather, sight, veil } from '../../../../arctic-engine/client/weather.ts';
import { FINE } from '../../../../arctic-engine/contracts/layers.ts';
import { FallingSnow, type Lamp } from '../../../../arctic-engine/effects/falling-snow.ts';
import type { Reveals } from '../../../../arctic-engine/effects/flecks.ts';
import { Powder } from '../../../../arctic-engine/effects/powder.ts';
import { breathe } from '../../../../arctic-engine/gpu/breathe.ts';
import { Backdrop } from '../../../../arctic-engine/land/backdrop.ts';
import { seeFar, type Landscape, type OpenLandscape } from '../../../../arctic-engine/land/landscape.ts';
import { mountains } from '../../../../arctic-engine/land/mountain.ts';
import { SnowGround } from '../../../../arctic-engine/land/snow-ground.ts';
import type { SnowLand } from '../../../../arctic-engine/land/snow-land.ts';
import { snowfieldOf } from '../../../../arctic-engine/land/snow-wind.ts';
import { StableSunShadow } from '../../../../arctic-engine/light/stable-sun-shadow.ts';
import { shownOf } from '../../../../arctic-engine/picture/film.ts';
import { drawScene, pictureOf } from '../../../../arctic-engine/picture/picture.ts';
import { aheadOf, PICKUP, speedOf, type Car } from '../../../../arctic-engine/sim/car.ts';
import type { Blow } from '../../../../arctic-engine/sim/solid.ts';
import { SkyAround } from '../../../../arctic-engine/sky/around.ts';
import { NOW, useLight } from '../../../../arctic-engine/sky/light.ts';
import { skyMaterial } from '../../../../arctic-engine/sky/sky.ts';
import { facing, type LightState } from '../../../../arctic-engine/sky/state.ts';
import { AURORA, DAY, DUSK, GOLDEN, NIGHT } from '../../../../arctic-engine/sky/states.ts';
import { POT } from '../sim/meal.ts';
import { EGG, FALL, LEVEL, level, SITE, WIND, type Body, type Yard } from '../sim/yard.ts';
import { Cook, Driver } from './bears.ts';
import { Chargers, LAMP_HIGH, LAMPS, PIECES, stand } from './scenery.ts';
import { Extras } from './extras.ts';
import { FRESH, TruckView } from './truck.ts';

const { clamp } = MathUtils;
/** The sun stands low over the far end of the yard, so that the front of the office is lit. */
const SIDE = new Vector3(-0.62, 0, -0.78).normalize();
/** Times of day, and how much lamps are needed. */
export const LIGHTS = { day: [DAY, 0], golden: [GOLDEN, 0.15], dusk: [DUSK, 1], night: [NIGHT, 1] } as const satisfies Record<string, readonly [LightState, number]>;
export type LightName = keyof typeof LIGHTS;
/** Where a build keeps the landscape of the Arctic Factory, seen from the page. */ const CONTENT = 'content/package/';
/** How bad the weather is, 0 to 1: it snows, and the sun still comes through. */ const SNOWS = 0.17;
/** The truck with its driver, who stands well above it, and what is between its wheels, as the truck sees them. Without the heaps of snow beside it and the ground below. */
const box = (half: number, low: number, high: number, rear: number, front: number) => new Box3(new Vector3(-half, low - PICKUP.high, rear), new Vector3(half, high - PICKUP.high, front)), TRUCK = [box(1.3, 0.62, 3.9, -3.05, 2.85), box(1.04, 0.1, 0.63, -2.4, 2.4)];
/** What only throws shadows is on this layer. */ const SHADE = 9;
/** No ground that a shadow can fall on lies lower. */ const FLOOR = 0;
/** Half the width of the land that has shadows. */ const NEAR = 46;
export interface Look { truck: Model; bear: Model; /** Points along each side of the picture of the far land; for checks without a graphics card. */ far?: number | undefined }
/** So far from the middle of any way that no machine has left its ridges. */ const PLAIN = 60;
/** `level` of the rules, for the graphics card. */
const paved: NonNullable<SnowLand['paved']> = (at) => { const { x, y: z } = at, k = FALL; return x.clamp(-k.end, k.end).sub(k.zero).mul(k.rise).mul(smoothstep(k.wall0, x.negate().sub(k.beside).max(0).add(k.wall1), z).oneMinus()).mul(smoothstep(k.far0, k.far1, max(x.abs(), z.add(3).abs())).oneMinus()).mul(smoothstep(0, k.ease, max(x.sub(k.zero).abs().sub(k.half), z.negate().add(k.drive)))).add(LEVEL) as unknown as Node<'float'>; };
/** The yard as the engine draws snowy ground: bare where the wind has swept, soft beyond the paving. */
const landOf = (yard: Yard, wide: boolean): SnowLand => ({ ground: yard.ground, ice: () => 0, lane: 16, pass: 3.5, wind: WIND, sea: wide ? 13_000 : 2600, farPoint: 0.1875, frayed: 0.035, ...(wide ? { paved, paving: [[0.45, 0.445, 0.425], [0.3, 0.3, 0.29]] as const } : {}), lay: (x, z) => ({ side: PLAIN, beyond: yard.beyond(x, z), tx: 0, tz: 1 }) });

export class World {
  readonly scene = new Scene(); readonly truck: TruckView; readonly bear: Driver; readonly cook: Cook; chargers!: Chargers; landscape: Landscape['receipt'] | null = null; ground!: SnowGround;
  private readonly renderer: WebGPURenderer; private readonly yard: Yard; private readonly light: LightState; private readonly lamps: number;
  private readonly sun = new DirectionalLight(); private readonly fill = new HemisphereLight(0xc8e0f2, 0x8fa4b4); private readonly shadow = new StableSunShadow(this.sun, null);
  private powder!: Powder; private snow!: FallingSnow; private extras!: Extras; private readonly mouth = new Vector3(); private readonly mover = { at: new Vector3(), goes: new Vector3() }; private readonly beams: Lamp[] = []; private opened: Landscape | null = null; private sky!: ReturnType<typeof skyMaterial>; private sphere!: SkyAround; private readonly cloud = veil(); private dome!: Mesh; private time = 0; private went: readonly [number, number] = [0, 0]; private cheer = false;

  private constructor(renderer: WebGPURenderer, yard: Yard, light: LightName, look: Look) { this.renderer = renderer; this.yard = yard; const [l, lamps] = LIGHTS[light]; this.light = facing(l, SIDE); this.lamps = lamps; this.truck = new TruckView(look.truck); this.bear = new Driver(look.bear); this.cook = new Cook(look.bear); this.truck.body.add(this.bear.root); this.scene.add(this.cook.root); }
  static async open(renderer: WebGPURenderer, yard: Yard, camera: PerspectiveCamera, light: LightName, look: Look, openLand: OpenLandscape | null, note: (text: string) => void) { const w = new World(renderer, yard, light, look); await w.build(camera, look, openLand, note); return w; }

  private async build(camera: PerspectiveCamera, look: Look, openLand: OpenLandscape | null, note: (text: string) => void) {
    const { scene, sun, renderer, yard, light } = this, night = light.night.much > 0, webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
    useLight(light); scene.fogNode = finished(); sight.land = true; camera.layers.enable(FINE);
    this.sky = skyMaterial(renderer, { shown: shownOf, ...(night ? { night, aurora: { ...AURORA, from: new Vector3(0.3, 0, 1).normalize() } } : {}) }); this.dome = new Mesh(new SphereGeometry(900, 48, 32), this.sky.material); this.dome.scale.setScalar(16); this.dome.frustumCulled = false; this.dome.renderOrder = 9; this.cloud.scale.setScalar(16); scene.add(this.dome, this.cloud);
    this.sphere = new SkyAround(renderer, light, { night }); scene.environment = this.sphere.texture; scene.environmentNode = around(scene.environment) as typeof scene.environmentNode;
    sun.castShadow = true; sun.shadow.mapSize.set(webgpu ? 4096 : 2048, webgpu ? 4096 : 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04; Object.assign(sun.shadow.camera, { left: -NEAR, right: NEAR, top: NEAR, bottom: -NEAR, near: 1, far: 260 }); sun.shadow.camera.layers.enable(SHADE); /* Never FINE: whatever sees that layer leaves out the plain shape that throws the shadow of the truck. */ scene.add(sun, sun.target, this.fill);
    note('Clearing the car park…'); await breathe(); const land = landOf(yard, !!openLand); void land.ground.grid; await breathe();
    this.ground = new SnowGround(land, { still: light.sun, now: NOW.sun }); scene.add(this.ground.root); await breathe();
    const over = pictureOf(renderer), reveals: Reveals = over?.over ? (ahead, soft) => over.reveals(ahead, soft) : null;
    this.powder = new Powder(renderer, snowfieldOf(land, light.sun, { shown: shownOf, hazed: hazed as never }), reveals); scene.add(this.powder.root, this.truck.root); seeFar(camera);
    let opened: Landscape | null = null;
    if (openLand) {
      note('Loading the office and the fjord…'); const eyes = [[0, 5, 0], [-22, 5, -14], [22, 5, -14], [-22, 5, 12], [20, 5, 12], [0, 5, 12]] as const;
      // The bay before the yard is frozen, so loose floes have no place; icebergs are frozen in farther out.
      opened = await openLand(new URL(CONTENT, document.baseURI).href, { at: SITE, eyes, scale: webgpu ? 1 : 2, keep: (kind, x, z, r) => kind === 'iceberg' && Math.hypot(x, z) - r > 190, pieces: [...PIECES.chargers, PIECES.leaning, PIECES.down], shadows: 110, far: true, shade: SHADE, follow: (node) => (/HOUSE/.test(node) ? 4 : /fence|gate|snow_bank/.test(node) ? 2.2 : 1), late: (node) => /\/parking/.test(node), swept: (node) => /\/parking/.test(node), simple: (node) => !/\/(office|parking|charger)/.test(node) }); this.landscape = opened.receipt; this.opened = opened; scene.add(opened.root);
      // The fjord is painted once, from the middle of the yard, in the light of this time of day.
      note('Painting the mountains…'); await breathe(); this.weather(); this.shadow.follow(new Vector3(), light.sun, 130); if (opened.far) scene.add(new Backdrop(renderer, opened.far, new Vector3(0, LEVEL + 4, -2), scene, sun, this.fill, { size: look.far }).root);
    } else { const all = new Group(); all.add(mountains({ sun: light.sun, air: 0.47 })); all.scale.setScalar(3.4); scene.add(all, stand(yard)); }
    this.chargers = new Chargers(yard, opened); this.extras = new Extras(yard, this.lamps, !!opened); scene.add(this.chargers.root, this.extras.root); opened?.glow?.(0.0015 + this.lamps * 0.007);
    // The flakes shine in the light of the lamps over the yard and in front of the truck.
    if (this.lamps > 0.5) { for (const [x, z] of LAMPS) this.beams.push({ at: new Vector3(x, level(x, z) + LAMP_HIGH, z), way: new Vector3(-x * 0.45, -LAMP_HIGH, -z * 0.45).normalize(), power: 46, from: 0.45, to: 0.85 }); for (let n = 0; n < 2; n++) this.beams.push({ at: new Vector3(), way: new Vector3(0, 0, 1), power: 60, from: 0.86, to: 0.98, colour: [1, 0.93, 0.8] }); }
    this.snow = new FallingSnow(renderer, snowfieldOf(land, light.sun, { shown: shownOf, hazed: hazed as never }), { haze: hazeAt as never, lamps: this.beams, reveals }); scene.add(this.snow.root);
    if (this.lamps > 0.5) for (const [x, z] of LAMPS) { const l = new SpotLight(0xffd9a0, 190, 42, 1.05, 0.8, 1.5); l.position.set(x, level(x, z) + LAMP_HIGH, z); l.target.position.set(x * 0.55, level(x * 0.55, z * 0.55), z * 0.55); scene.add(l, l.target); }
    const glow = new PointLight(0xff7a30, 2.6, 5, 1.6); glow.position.set(EGG[0], EGG[1] + 1.25, EGG[2] + 0.2); scene.add(glow);
    this.weather();
  }
  private weather() { setWeather(this.time, SNOWS, this.light, this.scene, this.sun, this.fill); }
  /** The snow is fresh again. */ clear() { this.ground.clear(); this.extras.clear(); FRESH.value = 0; }
  /** Something went well: the bear cheers. */ good() { this.cheer = true; }
  /** What the truck hit: snow, or bits of a charger, fly. */
  struck({ body, fast, x, y, z }: Blow<Body>, car: Car) {
    const post = body.kind === 'charger', much = Math.min(1, fast / 10); this.powder.emit(41, { kind: 'powder', count: (60 + 500 * much) * (post ? 0.3 : 1), x, y, z, vx: car.vx * 0.3, vy: (1.2 + much * 3) * (post ? 0.5 : 1), vz: car.vz * 0.3, wide: 0.6, wild: 1.5 + much * 3, size: 0.4, life: 1.6 });
    if (post) this.powder.emit(42, { kind: 'chips', count: 150 + 500 * much, x: body.x, y: level(body.x, body.z) + 0.7, z: body.z, vx: car.vx * 0.6, vy: 2 + much * 3, vz: car.vz * 0.6, wide: 0.35, wild: 2 + much * 4, size: 0.05, life: 1.3 }); if (post && fast > 3.2) this.extras.torn(body.x, body.z, car.vx, car.vz);
  }
  /** What the tyres throw up and press down since the last picture. */
  moved(car: Car, seconds: number) {
    const { contacts } = this.truck, { radius } = PICKUP.wheel, speed = speedOf(car), s = Math.sin(car.yaw), c = Math.cos(car.yaw), ahead = aheadOf(car); this.ground.press(0, contacts, speed, car.vz * s - car.vx * c); if (!seconds) return;
    const { powder, yard } = this; if (car.hit > 1.6) powder.emit(40, { kind: 'powder', count: 200 * Math.min(4, car.hit), x: car.x, y: car.y - 0.45, z: car.z, vx: car.vx * 0.5, vy: 1.4 + car.hit * 0.35, vz: car.vz * 0.5, wide: 1.5, wild: 2.5 + car.hit * 0.4, size: 0.5, life: 1.8 });
    contacts.forEach((k, n) => {
      const w = car.wheels[n]!; if (!w.load) return;
      const bare = yard.ground.height(k.x, k.z) < level(k.x, k.z) - 0.01 ? 0.45 : 1, deep = clamp(yard.beyond(k.x, k.z) / 2, 0, 1), spins = w.spin * radius - ahead, spin = Math.abs(spins), hard = clamp(speed / 14, 0, 1), skid = clamp(Math.abs(w.across) / 6, 0, 1), dig = clamp(spin / 8, 0, 1), rear = n > 1 ? 1.25 : 0.4, out = Math.sign(w.across), back = Math.sign(spins) * Math.min(7, spin);
      powder.emit(n * 3, { kind: 'powder', count: seconds * (80 * hard + 1100 * skid * hard + 760 * dig + 640 * deep * hard) * rear * bare, x: k.x - s * 0.44, y: k.y + 0.14, z: k.z - c * 0.44, vx: car.vx * 0.3 - s * back * 0.34 - c * out * skid * 3, vy: 1.1 + hard * 1.3 + deep + dig * 1.4, vz: car.vz * 0.3 - c * back * 0.34 + s * out * skid * 3, wide: 0.28, wild: 1 + hard + skid, size: 0.36 + 0.2 * deep + 0.12 * hard, life: 1.7 + hard * 0.6 });
      powder.emit(n * 3 + 1, { kind: 'clods', count: seconds * (170 * dig + 190 * skid * hard + 160 * deep * hard) * rear * bare, x: k.x - s * 0.4, y: k.y + 0.12, z: k.z - c * 0.4, vx: car.vx * 0.2 - s * back * 0.75, vy: 2.6 + dig * 2.2, vz: car.vz * 0.2 - c * back * 0.75, wide: 0.2, wild: 1.5, size: 0.06, life: 1.5 });
    });
  }
  /** `tall`: points of the picture from top to bottom. */
  update(time: number, seconds: number, camera: PerspectiveCamera, focus: Vector3, car: Car, tall: number, gas = 0) {
    this.time = time; this.sky.time.value = time; this.weather(); this.chargers.update(seconds);
    const ax = seconds ? (car.vx - this.went[0]) / seconds : 0, az = seconds ? (car.vz - this.went[1]) / seconds : 0, s = Math.sin(car.yaw), c = Math.cos(car.yaw); this.went = [car.vx, car.vz]; this.bear.update([clamp(ax * c - az * s, -12, 12), clamp(ax * s + az * c, -12, 12)], camera.position, this.cheer, this.truck.steering, seconds); this.cook.update(focus, this.cheer, seconds, Math.hypot(camera.position.x - EGG[0], camera.position.z - EGG[2])); this.cheer = false;
    // Smoke from the cooker on the terrace.
    if (seconds) this.powder.emit(44, { kind: 'powder', count: seconds * 9, x: EGG[0], y: EGG[1] + 1.15, z: EGG[2], vx: WIND.x * 0.5, vy: 1.1, vz: WIND.z * 0.5, wide: 0.16, wild: 0.25, size: 0.34, life: 2.6 });
    if (seconds) this.powder.emit(45, { kind: 'powder', count: seconds * 5, x: POT.x, y: EGG[1] + POT.high, z: POT.z, vx: WIND.x * 0.4, vy: 0.8, vz: WIND.z * 0.4, wide: 0.14, wild: 0.2, size: 0.24, life: 1.6 });
    FRESH.value = Math.min(1, FRESH.value + seconds / 80); this.extras.update(time, seconds, car, gas, this.powder, this.bear.mouth(this.mouth));
    const { at, goes } = this.mover, { beams } = this; at.set(car.x, car.y + 0.5, car.z); goes.set(car.vx, car.vy, car.vz); beams.slice(LAMPS.length).forEach((b, n) => { const side = n ? 0.6 : -0.6; b.at.set(car.x + s * 2.6 + c * side, car.y + 0.1, car.z + c * 2.6 - s * side); b.way.set(s, -0.08, c).normalize(); });
    this.snow.update(this.renderer, time, seconds, camera.position, WIND, this.mover);
    this.ground.update(time, camera.position, tall); this.powder.update(time, seconds, camera.position, tall); this.dome.position.copy(camera.position); this.cloud.position.copy(camera.position); this.shadow.follow(focus, this.light.sun, 130);
  }
  /** How much the lamps are needed. */ get dark() { return this.lamps; }
  /** `shown` false: the snow goes on, without a picture. */
  draw(camera: PerspectiveCamera, shown = true) { const { renderer } = this; this.ground.render(renderer); this.powder.render(renderer); if (!shown) return; camera.updateMatrixWorld(); this.opened?.look?.(camera, this.sun, FLOOR); drawScene(renderer, this.scene, camera, null, { over: [this.powder.air, this.snow.root], moving: TRUCK.map((box) => ({ object: this.truck.root, box })) }); }
}
