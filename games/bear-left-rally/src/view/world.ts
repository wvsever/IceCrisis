/** The stage as it is seen: light, sky, snow, the fjord around it, and what the car does to the snow. */
import { DirectionalLight, Group, HemisphereLight, MathUtils, type InstancedMesh, Mesh, type Object3D, PointLight, Scene, SphereGeometry, Vector3, type PerspectiveCamera } from 'three';
import { length, mix, positionWorld, smoothstep, uniform } from 'three/tsl';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { finished, hazed } from '../../../../arctic-engine/client/finish.ts';
import { around, CLEAR, setWeather, sight } from '../../../../arctic-engine/client/weather.ts';
import { Powder } from '../../../../arctic-engine/effects/powder.ts';
import { breathe } from '../../../../arctic-engine/gpu/breathe.ts';
import { FACTORY_LAMP_EXPOSURE, seeFar, type Landscape, type OpenLandscape } from '../../../../arctic-engine/land/landscape.ts';
import { mountains } from '../../../../arctic-engine/land/mountain.ts';
import { landIn, NearLand, PassingPicture } from '../../../../arctic-engine/land/passing-land.ts';
import { SnowGround } from '../../../../arctic-engine/land/snow-ground.ts';
import { snowfieldOf } from '../../../../arctic-engine/land/snow-wind.ts';
import { StableSunShadow } from '../../../../arctic-engine/light/stable-sun-shadow.ts';
import { shownOf } from '../../../../arctic-engine/picture/film.ts';
import { drawScene, pictureOf } from '../../../../arctic-engine/picture/picture.ts';
import { aheadOf, RALLY_CAR, speedOf, type Car } from '../../../../arctic-engine/sim/car.ts';
import { SkyAround } from '../../../../arctic-engine/sky/around.ts';
import { NOW, useLight } from '../../../../arctic-engine/sky/light.ts';
import { skyMaterial } from '../../../../arctic-engine/sky/sky.ts';
import { facing, type LightState, type Rgb } from '../../../../arctic-engine/sky/state.ts';
import { AURORA, DUSK, GOLDEN, NIGHT } from '../../../../arctic-engine/sky/states.ts';
import { FJORD, LAND, TAR, WIND, type Stage } from '../sim/stage.ts';
import type { Blow } from '../sim/solid.ts';
import { gustAt, windAt } from '../sim/wind.ts';
import { FINE } from '../../../../arctic-engine/contracts/layers.ts';
import type { Model } from '../../../../arctic-engine/assets/models.ts';
import { Waterfall } from './waterfall.ts';
import { treeOf, Woods } from './trees.ts';
import { belvedere } from './belvedere.ts';
import { bridges } from './bridges.ts';
import { CarView, sticks } from './car.ts';
import { SOFT } from '../sim/solid.ts';
import { Geiranger, spray } from './geiranger.ts';
import { lamps } from './lamps.ts';
import { landOf } from './land.ts';
import type { Grid } from '../sim/survey.ts';
import { norway } from './norway.ts';
import { ownAfar, peaks } from './peaks.ts';
import { DUST, gravelRoad, Lakes, scrub } from './strynefjell.ts';
import { Roadside } from './roadside.ts';
import { lodge } from './lodge.ts';
import { Sea } from './sea.ts';
import { snowWalls } from './snow-walls.ts';
import { village } from './village.ts';
import { quays } from './quays.ts';
import { TunnelView } from './tunnel.ts';
import { Windsocks } from './windsock.ts';

const { clamp } = MathUtils;
/** The sun stands low in the south-west, over the mouth of the fjord, and lights the eastern wall. */
const SIDE = new Vector3(-0.72, 0, 0.5).normalize();
/** Times of day, and how much the lamps of the car are needed. */
export const LIGHTS = { day: [CLEAR, 0], evening: [GOLDEN, 0.1], dusk: [DUSK, 1], night: [NIGHT, 1] } as const satisfies Record<string, readonly [LightState, number]>;
export type LightName = keyof typeof LIGHTS;
/** Where a build keeps the landscape of the Arctic Factory, seen from the page. */
const CONTENT = 'content/package/';
/** Where in a landscape the origin of its stage lies. */
const ORIGINS: { readonly [id: string]: readonly [x: number, z: number] | undefined } = { 'frozen-fjord': FJORD };
/** Whether the landscape in this build is the place of the stage. A build holds one landscape, and its list says which place that is. */
async function holds(id: string) { const r = await fetch(new URL('content/content.json', document.baseURI)); return r.ok && ((await r.json()) as { place?: string }).place === id; }
/** What the wheels throw up beside a road where no snow lies, and how high heath grows by the sea, in metres. */
const EARTH = [0.34, 0.28, 0.2] as const, COAST = 170;
/** Half the width of the land around the car that has shadows, and how high the eye stands for what is chosen once. */
const NEAR = 42;
/** No ground that a shadow can fall on lies lower. */ const FLOOR = -1;
/** What only throws shadows is on this layer. */ const SHADE = 9;

/** A number in the address of the page, for checks without a graphics card. */
/** How much the trees move where no wind is given, 0 to 1. */ const BREEZE = 0.16;
const debugged = (name: string) => { const q = new URLSearchParams(location.search); return (q.has('debug') && Number(q.get(name))) || undefined; };

export class World {
  readonly scene = new Scene(); readonly car: CarView; readonly ghost: CarView; private beside!: Roadside; landscape: Landscape['receipt'] | null = null;
  private readonly renderer: WebGPURenderer; private readonly stage: Stage; private readonly light: LightState; private readonly lamps: number;
  private readonly sun = new DirectionalLight(); private readonly fill = new HemisphereLight(0xc8e0f2, 0x8fa4b4); private readonly shadow = new StableSunShadow(this.sun, null);
  /** The tunnel, where the stage has one; its two nearest lamps, and how far they and not the sky light what is close to the car. */ tunnel: TunnelView | null = null; private readonly near = [new PointLight(0xffffff, 0, 24, 1.6), new PointLight(0xffffff, 0, 24, 1.6)] as const; private readonly roof = { much: uniform(0), light: uniform(new Vector3()), at: uniform(new Vector3()) };
  /** Seconds into the run, which say where the gusts of the wind are. */ run = 0; private socks: Windsocks | null = null;
  /** The river that falls down the wall, where the stage has it. */ private fall: Waterfall | null = null;
  /** The waterfalls and the village across the fjord, where the stage has them. */ private afar: Geiranger | null = null;
  /** The trees, where the stage has them. */ woods: Woods | null = null;
  /** Bushes and loose stones beside a gravel road: too small to be missed in the water. */ private low: Group | null = null; private all = false;
  /** Lakes among the hills, where the stage has them. */ private lakes: Lakes | null = null;
  /** Open water, where the stage has it. */ sea: Sea | null = null;
  ground!: SnowGround; private passing: PassingPicture | null = null; private close: NearLand | null = null; private opened: Landscape | null = null; private powder!: Powder; private sky!: ReturnType<typeof skyMaterial>; private sphere!: SkyAround; private dome!: Mesh; private time = 0; /** Seconds of this picture. */ private beat = 0; /** How much snow the wheels have thrown up from deep snow lately, 0 to about 1. */ private thick = 0;

  private constructor(renderer: WebGPURenderer, stage: Stage, light: LightName, car: Model) { this.renderer = renderer; this.stage = stage; const [l, lamps] = LIGHTS[light], from = stage.hills?.sun; this.light = facing(l, from ? new Vector3(from[0], 0, from[1]).normalize() : SIDE); this.lamps = lamps; sticks(stage.gravel ? [0.3, 0.28, 0.25] : stage.hills?.thawed ? [0.17, 0.14, 0.1] : null); this.car = new CarView(car); this.ghost = new CarView(car, true); }
  static async open(renderer: WebGPURenderer, stage: Stage, camera: PerspectiveCamera, light: LightName, car: Model, openLand: OpenLandscape | null, note: (text: string) => void) { const w = new World(renderer, stage, light, car); await w.build(camera, openLand, note); return w; }

  private async build(camera: PerspectiveCamera, given: OpenLandscape | null, note: (text: string) => void) {
    // The islands of the Factory lie on the same numbers as the stage, so its rock takes over where the snow of the road ends. The other hills are of the game alone.
    const openLand = given && (await holds(this.stage.id)) ? given : null, at = ORIGINS[this.stage.id] ?? FJORD, islands = !!this.stage.hills?.ocean && !this.stage.hills.fjord, { scene, sun, renderer, stage, light } = this, night = light.night.much > 0, webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
    useLight(light); scene.fogNode = finished(); sight.land = true; camera.layers.enable(FINE);
    this.sky = skyMaterial(renderer, { shown: shownOf, ...(night ? { night, aurora: { ...AURORA, from: SIDE } } : {}) }); this.dome = new Mesh(new SphereGeometry(900, 48, 32), this.sky.material); this.dome.scale.setScalar(16); this.dome.frustumCulled = false; this.dome.renderOrder = 9; scene.add(this.dome);
    this.sphere = new SkyAround(renderer, light, { night }); scene.environment = this.sphere.texture; scene.environmentNode = around(scene.environment) as typeof scene.environmentNode;
    sun.castShadow = true; sun.shadow.mapSize.set(webgpu ? 4096 : 2048, webgpu ? 4096 : 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.04; // The low sun sees the land from the side, so the map is as flat as that: then its points are not drawn out to steps on the ground. Hills need some more.
    const flat = Math.min(NEAR, NEAR * light.sun.y + 13); Object.assign(sun.shadow.camera, { left: -NEAR, right: NEAR, top: flat, bottom: -flat, near: 1, far: 260 }); sun.shadow.camera.layers.enable(SHADE); /* With a layer of its own it does not take over those of the eye, and so it sees the plain shape of the car. */ scene.add(sun, sun.target, this.fill);
    note('Ploughing the road…'); await breathe(); const { around: all, own, line } = stage.hills ?? {}, plain = landOf(stage, !!openLand || islands, !!openLand && islands), land = all && own ? { ...plain, afar: ownAfar(own, all, light.sun, line) } : plain; void land.ground.grid; await breathe();
    const where = { still: light.sun, now: NOW.sun }; this.ground = new SnowGround(land, where); scene.add(this.ground.root); await breathe();
    const over = pictureOf(renderer); this.powder = new Powder(renderer, snowfieldOf(land, light.sun, { shown: shownOf, hazed: hazed as never, ...(stage.gravel ? { dust: DUST } : stage.hills?.thawed ? { dust: EARTH } : {}) }), over?.over ? (ahead, soft) => over.reveals(ahead, soft) : null); scene.add(this.powder.root); this.beside = new Roadside(stage); this.ghost.clear = 0; scene.add(this.beside.root, this.car.root, this.ghost.root); seeFar(camera);
    if (openLand) {
      note(islands ? 'Loading the islands…' : 'Loading the fjord…'); const { road, ground } = stage, eyes = Array.from({ length: 24 }, (_, n) => { const p = road.pointAt((n / 23) * road.length); return [p.x, ground.height(p.x, p.z) + 2, p.z] as const; });
      // On a frozen sea loose floes have no place; icebergs are frozen in, but not on the stage.
      const l = await openLand(new URL(CONTENT, document.baseURI).href, { at, eyes, scale: webgpu ? 1 : 2, structures: { lampExposure: FACTORY_LAMP_EXPOSURE, castShadows: true }, shadows: 70, shade: SHADE, follow: (node) => (/HOUSE|SHIP|PLATFORM/.test(node) ? 2 : /PROP|ROAD/.test(node) ? 1 : 0), simple: (_, level) => level > 1, keep: (kind, x, z, r) => !islands && kind === 'iceberg' && (x + r < LAND.x || x - r > LAND.x + LAND.w || z + r < LAND.z || z - r > LAND.z + LAND.h) });
      this.landscape = l.receipt; this.opened = l; scene.add(l.root);
      if (!islands) {
      // Rock is dear, and the road runs for kilometres along its foot: only what is close by is drawn in full.
      note('Painting the mountains…'); await breathe(); this.weather(); this.shadow.follow(new Vector3(), light.sun, 130); const pieces = landIn(l.root), p = road.pointAt(stage.start); this.passing = new PassingPicture(renderer, pieces, scene, sun, this.fill, { size: debugged('far'), patient: new URLSearchParams(location.search).has('still') }); this.passing.whole(renderer, new Vector3(p.x, ground.height(p.x, p.z) + 2.5, p.z)); this.close = new NearLand(pieces, this.passing.worn); }
    }
    if (stage.hills?.around) { note('Raising the mountains…'); await breathe(); { const { around: all, finer, islands: near, beyond, own, afar, line, thawed, grown } = stage.hills, rim = ({ x, z, width, height, step }: Grid) => ({ x, z, w: (width - 1) * step, h: (height - 1) * step }); if (near) { const as = { air: 0.095, thawed: { top: COAST, at: thawed! } }; scene.add(peaks(all, [rim(near)], light.sun, as), peaks(near, [stage.land], light.sun, as)); } else { const thin = finer && !beyond ? { air: 0.045, bare: 0.62 } : {}, edge = own && ([900, 3000] as const); scene.add(peaks(all, [stage.land, ...(finer ? [{ x: finer.x, z: finer.z, w: (finer.width - 1) * finer.step, h: (finer.height - 1) * finer.step }] : [])], light.sun, { line: (afar && line) ?? (grown && 230), joint: stage.hills.joint, thawed: thawed && { top: 540, at: thawed }, near: edge, ...thin })); if (finer) scene.add(peaks(finer, [], light.sun, beyond ? { line: afar && line, among: all, near: edge, ...(afar ? { wet: spray(afar.falls) } : {}) } : { ...thin, bare: 0.95 })); /* They go in under the edge of those around, so no gap shows. */ if (beyond && !own) { await breathe(); /* Those around already end on them. */ scene.add(peaks(beyond, [rim(all)], light.sun)); } else if (beyond) scene.add(peaks(beyond, [{ x: all.x + beyond.step, z: all.z + beyond.step, w: (all.width - 1) * all.step - 2 * beyond.step, h: (all.height - 1) * all.step - 2 * beyond.step }], light.sun, { line: afar && line, air: 0.065, reach: 13_000 })); } } if (stage.hills.afar) { this.afar = new Geiranger(stage, light.sun, this.lamps); scene.add(this.afar.root); } if (stage.hills.river) { this.fall = new Waterfall(stage); scene.add(this.fall.root); } }
    else if (!openLand || islands) { const all = new Group(), wide = islands ? 6.4 : 3.4; /* Drawn larger they stand as much further off, and the haze of their own size would hide them. */ all.add(mountains({ sun: light.sun, air: 1.6 / wide, ...(islands ? { open: Math.PI, ends: [1.15, 1.9] as const } : {}) })); all.scale.set(wide, 3.4 * (stage.hills?.peaks ?? 1), wide); scene.add(all); }
    if (stage.gravel) { scene.add(gravelRoad(stage)); } else if (stage.paved) scene.add(bridges(stage, openLand ? SHADE : null, this.lamps));
    if (stage.hills?.thawed) { this.low = scrub(stage); scene.add(this.low); }
    if (stage.walls) { note('Cutting through the snow…'); await breathe(); scene.add(snowWalls(stage)); }
    if (stage.hills?.lodge) scene.add(lodge(stage, this.lamps));
    if (stage.tunnel) {
      note('Digging the tunnel…'); await breathe(); this.tunnel = new TunnelView(stage, this.lamps, light.lit); scene.add(this.tunnel.root, ...this.near);
      const { much, light: own, at } = this.roof, under = much.mul(smoothstep(13, 8, length(positionWorld.sub(at)))); scene.environmentNode = mix(around(scene.environment) as unknown as Node<'vec3'>, own as unknown as Node<'vec3'>, under) as unknown as typeof scene.environmentNode;
    }
    if (stage.hills?.lakes) { note('Filling the lakes…'); await breathe(); this.lakes = new Lakes(stage); scene.add(this.lakes.root); }
    if (stage.sea) { note('Letting the sea in…'); await breathe(); this.sea = new Sea(renderer, stage, !!openLand || !!stage.hills?.islands, this.lamps); scene.add(this.sea.root); }
    if (stage.wind) { this.socks = new Windsocks(stage, stage.wind); scene.add(this.socks.root); }
    if (stage.hills) { note('Planting the woods…'); await breathe(); scene.add(norway(stage, stage.wind ?? WIND, this.lamps)); if (stage.hills.lamps) scene.add(lamps(stage, this.lamps)); const trees = stage.solid.all.filter((b) => b.kind === 'tree').map((b) => treeOf(stage.id, b, stage.ground.height(b.x, b.z))); if (trees.length) { this.woods = new Woods(trees, stage.wind ?? WIND, light.colour.map((v) => v * light.strength) as unknown as Rgb, { sun: light.sun, sky: light.high, across: NEAR, along: flat / light.sun.y, height: (x, z) => stage.ground.height(x, z) }, stage.hills.thawed ? 0.12 : undefined); scene.add(this.woods.root); } }
    if (stage.hills?.found) { note('Building the houses…'); await breathe(); scene.add(village(stage, this.lamps)); if (stage.hills.found.quays.length) scene.add(quays(stage, this.lamps)); if (stage.hills.found.deck) scene.add(belvedere(stage, stage.hills.found.deck)); }
    this.weather();
  }
  private weather() {
    setWeather(this.time, 0, this.light, this.scene, this.sun, this.fill); if (!this.tunnel) return; const { car } = this.tunnel, { roof } = this;
    roof.much.value = car.roofed; roof.light.value.copy(car.around).divideScalar(Math.max(0.01, this.scene.environmentIntensity)); this.fill.intensity *= 1 - 0.8 * car.roofed; this.near.forEach((l, n) => { const from = car.lamps[n]!; l.position.copy(from.at); l.intensity = from.much; l.color.setRGB(from.colour[0]!, from.colour[1]!, from.colour[2]!); });
  }

  /** Draws the first picture with all that stands on the stage in it, also what is out of sight or too far to show: a piece, a shadow or a material that is new while the car drives holds up the picture. Of the great landscapes, which choose for themselves what they load, only what stands beside the road. */
  first(draw: () => void) { this.all = true; try { draw(); } finally { this.all = false; } }
  private whole(draw: () => void) {
    const cut: Mesh[] = [], off: Object3D[] = []; (this.opened ? this.beside.root : this.scene).traverse((o) => { if (o instanceof Mesh && o.frustumCulled) { o.frustumCulled = false; cut.push(o); } });
    for (const o of [...this.ground.solid.children, ...(this.low?.children ?? [])]) if (!o.visible) { o.visible = true; off.push(o); }
    try { draw(); } finally { for (const o of cut) o.frustumCulled = true; for (const o of off) o.visible = false; }
  }
  /** The snow is fresh again, and all that fell stands. */
  clear() { this.thick = 0; this.ground.clear(); this.beside.update([], 0, 1, 0); }
  /** What the car hit: snow and splinters fly. Not when it only leans against something, as it then does in every step. */
  struck({ body, hard, x, y, z }: Blow, car: Car) {
    if (hard < SOFT) return; this.car.struck({ hard, x, z }, car); /* From bare rock in a tunnel no snow flies. */ if (body.kind === 'wall') return; const ice = body.kind === 'ice', much = Math.min(1, hard / 12); const bare = !ice && body.kind !== 'tree'; /* Stone and rails hold only a little snow, and a car that slides along them strikes them in every step: what flies must not hide the road. */ this.powder.emit(41, { kind: 'powder', count: bare ? 6 + 90 * much : 60 + 500 * much, x, y, z, vx: car.vx * 0.3, vy: (bare ? 0.6 : 1.2) + much * (bare ? 1.5 : 3), vz: car.vz * 0.3, wide: bare ? 0.3 : 0.6, wild: 1.5 + much * (bare ? 1.5 : 3), size: bare ? 0.22 : 0.4, life: bare ? 0.7 : 1.6 });
    if (ice) this.powder.emit(42, { kind: 'chips', count: 60 + 500 * much, x, y, z, vx: car.vx * 0.2, vy: 1.5 + much * 2.5, vz: car.vz * 0.2, wide: 0.5, wild: 2 + much * 4, size: 0.05, life: 1.2 });
  }
  /** The car falls into the sea. */
  plunged(car: Car) { this.sea?.plunge(car.x, car.z, Math.min(25, Math.hypot(car.vx, car.vy, car.vz))); }
  /** What the tyres throw up and press down since the last picture, and what falls over. */
  moved(car: Car, down: readonly number[], seconds: number) {
    if (this.tunnel) { this.tunnel.update(car); this.roof.at.value.set(car.x, car.y, car.z); }
    const { contacts } = this.car, speed = speedOf(car), s = Math.sin(car.yaw), c = Math.cos(car.yaw), slip = car.vz * s - car.vx * c, ahead = aheadOf(car), way = speed || 1; this.beat = seconds; this.beside.update(down, speed ? car.vx / way : s, speed ? car.vz / way : c, seconds); this.ground.press(0, this.stage.paved ? contacts.map((k) => (this.stage.road.locate(k.x, k.z).far < this.stage.half + 0.3 || (this.stage.hills?.thawed?.(k.x, k.z) ?? 1) < 0.4 ? { ...k, press: 0 } : k)) : contacts, speed, slip); if (!seconds) return;
    const { powder, stage } = this; this.blows(car, seconds);
    const bare = (this.tunnel?.car.roofed ?? 0) > 0;
    /* A car that lands on bare asphalt throws up no snow. */ const clean = bare || (stage.paved && !stage.gravel && stage.road.locate(car.x, car.z).far < TAR);
    if (car.bang > 1 && !clean) powder.emit(43, { kind: 'powder', count: 150 * Math.min(4, car.bang), x: car.x, y: car.y - 0.3, z: car.z, vx: car.vx * 0.6, vy: 1.5, vz: car.vz * 0.6, wide: 1.6, wild: 3, size: 0.5, life: 1.8 });
    if (car.hit > 1.6 && !clean) powder.emit(40, { kind: 'powder', count: 200 * Math.min(4, car.hit), x: car.x, y: car.y - 0.35, z: car.z, vx: car.vx * 0.5, vy: 1.4 + car.hit * 0.35, vz: car.vz * 0.5, wide: 1.3, wild: 2.5 + car.hit * 0.4, size: 0.5, life: 1.8 });
    // A cloud that nobody can look through gets no denser, only slower to draw. So the first splash is whole, and after it less comes; the same for wheels that spin in one place.
    let digs = 0; const less = 1 / (1 + 2.2 * this.thick), still = clamp((speed + 4) / 16, 0.3, 1);
    contacts.forEach((k, n) => {
      const w = car.wheels[n]!; if (!w.load) return;
      // Nothing flies up from bare asphalt.
      if (bare || (stage.paved && !stage.gravel && stage.road.locate(k.x, k.z).far < TAR)) return;
      if (stage.gravel || stage.hills?.thawed) { this.dust(car, k, n, speed, ahead); return; }
      const ice = stage.ice(k.x, k.z), { far } = stage.road.locate(k.x, k.z), deep = clamp((far - 3.2) / 2.2, 0, 1), spin = Math.abs(w.spin * RALLY_CAR.wheel.radius - ahead), hard = clamp(speed / 32, 0, 1), skid = clamp(Math.abs(w.across) / 9, 0, 1), dig = clamp(spin / 8, 0, 1), rear = n > 1 ? 1 : 0.45, out = Math.sign(w.across), back = Math.sign(w.spin * RALLY_CAR.wheel.radius - ahead) * Math.min(6, spin);
      const much = (90 * hard + 620 * hard * hard + 1500 * skid * hard + 750 * dig * still * (1 - deep + deep * less) + 1900 * deep * hard * less) * rear; digs += (deep * (hard + dig * 0.5) * rear) / 1.8;
      powder.emit(n * 3, { kind: 'powder', count: seconds * much * (1 - 0.8 * ice), x: k.x - s * 0.34, y: k.y + 0.12, z: k.z - c * 0.34, vx: car.vx * 0.42 - s * back * 0.3 - c * out * skid * 3, vy: 0.9 + hard * 1.7 + deep * 1.5 + dig, vz: car.vz * 0.42 - c * back * 0.3 + s * out * skid * 3, wide: 0.2, wild: 0.8 + hard + skid, size: 0.28 + 0.22 * deep + 0.14 * hard, life: 1.5 + hard * 0.8 });
      powder.emit(n * 3 + 1, { kind: 'clods', count: seconds * (110 * dig + 130 * skid * hard + 210 * deep * hard) * rear * (1 - ice), x: k.x - s * 0.3, y: k.y + 0.1, z: k.z - c * 0.3, vx: car.vx * 0.25 - s * back * 0.7, vy: 2.4 + dig * 2, vz: car.vz * 0.25 - c * back * 0.7, wide: 0.15, wild: 1.5, size: 0.05, life: 1.5 });
      if (ice > 0.35) powder.emit(n * 3 + 2, { kind: 'chips', count: seconds * (130 * hard + 800 * skid + 420 * dig) * ice, x: k.x, y: k.y + 0.05, z: k.z, vx: car.vx * 0.4 - s * back * 0.5, vy: 1.2 + skid * 1.8, vz: car.vz * 0.4 - c * back * 0.5, wide: 0.15, wild: 1.5, size: 0.03, life: 0.8 });
    });
    this.thick += (Math.min(1, digs) - this.thick) * (1 - Math.exp(-seconds / 0.6));
  }
  /** A wheel on gravel: fine dust that hangs behind the car, more the faster it goes and the more it slides, and stones that fly where they lie loose. On the heath beside it there is hardly any. */
  private dust(car: Car, k: { readonly x: number; readonly y: number; readonly z: number }, n: number, speed: number, ahead: number) {
    const { stage, powder } = this, w = car.wheels[n]!, { far } = stage.road.locate(k.x, k.z), on = clamp((stage.half + 0.8 - far) / 0.8, 0, 1), loose = stage.gravel?.(k.x, k.z) ?? 0.2, s = Math.sin(car.yaw), c = Math.cos(car.yaw), spin = Math.abs(w.spin * RALLY_CAR.wheel.radius - ahead), hard = clamp(speed / 32, 0, 1), skid = clamp(Math.abs(w.across) / 8, 0, 1), dig = clamp(spin / 8, 0, 1), rear = n > 1 ? 1 : 0.4, out = Math.sign(w.across), back = Math.sign(w.spin * RALLY_CAR.wheel.radius - ahead) * Math.min(6, spin), seconds = this.beat;
    powder.emit(n * 3, { kind: 'powder', count: seconds * (60 * hard + 620 * hard * hard + 900 * skid * hard + 420 * dig) * rear * (0.15 + 0.85 * on), x: k.x - s * 0.34, y: k.y + 0.14, z: k.z - c * 0.34, vx: car.vx * 0.3 - s * back * 0.3 - c * out * skid * 2, vy: 0.8 + hard * 1.1 + dig, vz: car.vz * 0.3 - c * back * 0.3 + s * out * skid * 2, wide: 0.25, wild: 0.7 + hard + skid, size: 0.34 + 0.2 * hard, life: 2 + hard * 1.4 });
    powder.emit(n * 3 + 1, { kind: 'clods', count: seconds * (12 * hard + 240 * dig + 260 * skid * hard + 60 * loose * hard) * rear * (0.3 + 0.7 * loose), x: k.x - s * 0.3, y: k.y + 0.08, z: k.z - c * 0.3, vx: car.vx * 0.3 - s * back * 0.9 - c * out * skid * 3, vy: 1.7 + dig * 2.4 + skid, vz: car.vz * 0.3 - c * back * 0.9 + s * out * skid * 3, wide: 0.12, wild: 1.4 + skid, size: 0.032, life: 1.1 });
  }
  /** A gust lifts loose snow off the banks beside the road, ahead of the car as well. */
  private blows(car: Car, seconds: number) {
    const { stage, powder } = this, { wind, road } = stage; if (!wind) return;
    const { s } = road.locate(car.x, car.z), on = s + Math.random() * 70 - 6, q = road.pointAt(on), left = road.pointAt(on, 7), way = (left.x - q.x) * wind.x + (left.z - q.z) * wind.z > 0 ? -1 : 1, p = road.pointAt(on, way * (6 + Math.random() * 7)), y = stage.bed.height(p.x, p.z); if (y < 0.5 || y < stage.level(on) - 3 || (stage.hills?.thawed?.(p.x, p.z) ?? 1) < 0.5) return;
    const g = gustAt(wind, p.x, p.z, this.run) * wind.bare(on); if (g < 0.2) return;
    powder.emit(44, { kind: 'powder', count: seconds * 9000 * g, x: p.x, y: y + 0.25, z: p.z, vx: wind.x * wind.gust * 0.6 * g, vy: 0.7, vz: wind.z * wind.gust * 0.6 * g, wide: 1.6, wild: 1.1, size: 0.34, life: 1.5 });
  }
  /** `tall`: points of the picture from top to bottom. */
  update(time: number, seconds: number, camera: PerspectiveCamera, focus: Vector3, tall: number) {
    this.time = time; this.sky.time.value = time; this.weather(); this.passing?.follow(this.renderer, camera.position, seconds); this.close?.look(camera.position); this.ground.update(time, camera.position, tall); this.fall?.update(time, seconds, camera.position, this.powder); this.afar?.update(time); this.lakes?.update(time); /* A bush half a metre high is no point of the picture any more. */ for (const o of this.low?.children ?? []) { const { center, radius } = (o as InstancedMesh).boundingSphere!; o.visible = center.distanceTo(camera.position) - radius < 700; } this.powder.update(time, seconds, camera.position, tall); this.sea?.update(time, seconds, camera.position, this.run); this.socks?.update(this.run, time, camera.position); const { wind } = this.stage; this.woods?.update(time, camera.position, wind ? Math.min(1, windAt(wind, focus.x, focus.z, this.stage.road.locate(focus.x, focus.z).s, this.run) / 20) : BREEZE, focus); this.dome.position.copy(camera.position); this.shadow.follow(focus, this.light.sun, 130);
  }
  /** How much the lamps are needed. */ get dark() { return Math.max(this.lamps, 0.4 * (this.tunnel?.car.roofed ?? 0)); }
  /** `shown` false: the snow goes on, without a picture. */
  draw(camera: PerspectiveCamera, shown = true) { const { renderer } = this; this.ground.render(renderer); this.powder.render(renderer); if (!shown) return; camera.updateMatrixWorld(); if (this.all) this.whole(() => this.picture(camera)); else this.picture(camera); }
  private picture(camera: PerspectiveCamera) { const { renderer } = this; this.lakes?.reflect(renderer, this.scene, camera, this.sun, [this.powder.root, this.ghost.root, ...(this.low ? [this.low] : [])], this.all); this.sea?.reflect(renderer, this.scene, camera, this.sun, [this.powder.root, this.ghost.root]); this.opened?.look?.(camera, this.sun, FLOOR); drawScene(renderer, this.scene, camera, null, { over: [this.powder.air] }); }
}
