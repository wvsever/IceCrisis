import { comb, FUR } from '../creatures/simulated-fur.ts';
import { Color, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry, Vector3, type Material } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { Air } from '../effects/air.ts';
import { Bursts } from '../effects/bursts.ts';
import type { Reveals } from '../effects/flecks.ts';
import { Heights } from '../effects/heights.ts';
import { Snow } from '../effects/snowfall.ts';
import { shownOf } from '../picture/film.ts';
import { drawScene, pictureOf } from '../picture/picture.ts';
import { StableSunShadow } from '../light/stable-sun-shadow.ts';
import { SkyAround } from '../sky/around.ts';
import { NOW, useLight } from '../sky/light.ts';
import { skyMaterial } from '../sky/sky.ts';
import { blend, facing, type LightState } from '../sky/state.ts';
import { AURORA } from '../sky/states.ts';
import { NOISE } from '../tsl/noise.ts';
import type { Models } from './assets.ts';
import { finished, grey, hazeAt, toSun } from './finish.ts';
import { Backdrop } from '../land/backdrop.ts';
import { landIn, NearLand } from '../land/passing-land.ts';
import { seaBeyond, seeFar, type Landscape } from '../land/landscape.ts';
import { IceView, SHADE } from '../ice/floes.ts';
import { Sea } from './sea.ts';
import { FINE, reflections } from './reflection.ts';
import { seaHeight, seaTime, swellAt } from './swell.ts';
import { weather } from '../creatures/coat.ts';
import { Tracks } from './tracks.ts';
import { around, CLEAR, setWeather, sight, veil } from './weather.ts';
import { across, along, gust, windGone, windSpeed, windWay } from './wind.ts';

/** What the snow and the spray know about this world. */
const airOver = (ice: Heights) => ({ time: seaTime, sun: toSun, white: NOW.air, grey, haze: hazeAt, heightOf: ice.at, wind: { way: windWay, speed: windSpeed, gone: windGone, along, across, gust } }) as unknown as Air;

/** Sky, light, sea, ice and snow: what both games have around their bears. */
export class Stage {
  readonly scene = new Scene(); readonly ice = new IceView(NOISE, swellAt); private readonly heights = new Heights(); private readonly air = airOver(this.heights); readonly snow: Snow; readonly bursts: Bursts; readonly scenery = new Group();
  private readonly sun = new DirectionalLight(); private readonly shadow = new StableSunShadow(this.sun, null); private readonly fill = new HemisphereLight(0xc8e0f2, 0x6d97a8); private readonly side: Vector3; private readonly sky: ReturnType<typeof skyMaterial>; private readonly around: SkyAround;
  /** The time of day, before any weather: the one it was, the one it becomes, and how far it is, 0 to 1. */ private from: LightState; private to: LightState; private gone = 1; private takes = 1;
  private readonly dome: Mesh; private readonly cloud = veil(); private readonly sea: Mesh; private readonly farSea = new Group();
  private readonly renderer: WebGPURenderer;
  private readonly gradeHeight = () => this.ice.grade(null);
  /** What bears leave in the snow and in the air. */ readonly tracks: Tracks;
  readonly water: Sea;
  /** `direction`: to the sun of a clear day. At other times it stands on the same side, unless the light says otherwise. `night`: whether it can get dark here. */
  constructor(renderer: WebGPURenderer, direction: Vector3, { night = false } = {}) {
    this.renderer = renderer; const reveals: Reveals = pictureOf(renderer)?.over ? (ahead, soft) => pictureOf(renderer)!.reveals(ahead, soft) : null; this.snow = new Snow(this.air, renderer, reveals); this.bursts = new Bursts(this.air, reveals); this.water = new Sea(renderer, NOISE);
    this.side = direction.clone().normalize(); const { scene, sun } = this; this.from = this.to = { ...CLEAR, sun: this.side }; useLight(this.to);
    FUR.on = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true; scene.fogNode = finished(); this.sky = skyMaterial(renderer, { shown: shownOf, ...(night ? { night, aurora: { ...AURORA, from: this.side } } : {}) });
    const ball = new SphereGeometry(900, 40, 24), sky = this.around = new SkyAround(renderer, this.to, { night }); scene.environment = sky.texture; scene.environmentNode = around(scene.environment) as typeof scene.environmentNode;
    this.dome = new Mesh(ball, this.sky.material); this.dome.frustumCulled = false; this.dome.renderOrder = 0.45; this.dome.scale.setScalar(2);
    this.sea = new Mesh(new PlaneGeometry(1400, 1400, 280, 280), this.water.material); this.sea.rotation.x = -Math.PI / 2; this.sea.receiveShadow = true;
    // Water and sky come after everything solid, so no work goes into what is hidden behind ice and land.
    this.sea.renderOrder = 0.4;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 190 }); for (const layer of [0, FINE, SHADE]) sun.shadow.camera.layers.enable(layer);
    scene.add(this.dome, this.cloud, this.sea, this.farSea, sun, sun.target, this.fill, this.ice.root, this.snow.root, this.bursts.root, this.scenery);
    this.tracks = new Tracks(this.side, this.water, !!pictureOf(renderer)?.parts.contact); scene.add(this.tracks.root);
  }
  /** Icebergs that stand still: x, z, size and turn of each. */
  bergs(models: Models, places: readonly (readonly [number, number, number, number])[]) {
    for (const [x, z, size, turn] of places) { const b = models.berg.clone(); b.position.set(x, -0.4, z); b.scale.setScalar(size); b.rotation.y = turn; b.traverse((o) => { if (o instanceof Mesh) o.castShadow = o.receiveShadow = true; }); this.scenery.add(b); }
  }
  /** Real land up to the horizon, in place of the icebergs; `eye` is the middle of where bears go. The sea then reaches further too, and the air is clear. */
  wide({ root, far }: Pick<Landscape, 'root' | 'far'>, camera: PerspectiveCamera, eye = new Vector3(0, 3, 0), size?: number) {
    this.scenery.clear(); this.scenery.add(root); this.farSea.add(seaBeyond(this.water.material)); sight.land = true; this.dome.scale.setScalar(16); this.sky.faint.value = 1; seeFar(camera);
    // Most of a boulder or the ground under a house is hidden in the land, and that hides much of the houses too. So they come after it, or they would be worked out in vain.
    root.traverse((o) => { if (!(o instanceof Mesh)) return; const { name } = o.material as Material; if (name === 'af-rock/placed') o.renderOrder = 6.1; else if (name.startsWith('af-structure')) o.renderOrder = 6.2; });
    // Land that no bear comes near is painted once, in the light of now without weather; its dear material would be drawn twice for every picture, as the water mirrors it.
    // Of the land that players do come near only what is close by is drawn in full, and the mirror in the water sees the picture of all of it.
    if (far) { const pieces = landIn(root); setWeather(0, 0, this.light, this.scene, this.sun, this.fill); this.shadow.follow({ x: 0, y: 0, z: 0 }, this.light.sun, 90); this.far = { land: new Backdrop(this.renderer, far, eye, this.scene, this.sun, this.fill, { size, also: pieces }), light: this.falling(new Color()) }; this.scenery.add(this.far.land.root); this.close = new NearLand(pieces, this.far.land.worn, { reach: 110, layer: FINE }); }
  }
  private far: { land: Backdrop; light: Color } | null = null; private close: NearLand | null = null;
  /** The light on land, roughly: half of it lies well in the sun. */
  private falling(to: Color) { const { sun, fill } = this; return to.copy(sun.color).multiplyScalar(sun.intensity * 0.5).add(this.shade.copy(fill.color).multiplyScalar(fill.intensity)); }
  private readonly shade = new Color();
  /** Lets it become another time of day, such as one of the engine's states, in so many seconds. A light with the sun of this place keeps it on that side. */
  become(light: LightState, seconds = 0) { this.from = this.light; this.to = facing(light, this.side); this.gone = seconds > 0 ? 0 : 1; this.takes = seconds; }
  /** The time of day now, without the weather. */
  get light(): LightState { return blend(this.from, this.to, this.gone); }
  /** Seconds in the world, and since the last picture, for the fur. */ private now = 0; private passed = 0;
  /** `storm` is 0 to 1. */
  update(seconds: number, passed: number, camera: PerspectiveCamera, focus: Vector3, storm: number, quality: number) {
    this.now = seconds; this.passed = passed;
    weather.storm = storm; seaTime.value = seconds; seaHeight.value = 1 + storm * storm * 2.2; camera.layers.enable(FINE); this.close?.look(camera.position);
    this.sky.time.value = seconds; if (this.gone < 1) this.gone = Math.min(1, this.gone + passed / this.takes); const { light } = this; setWeather(seconds, storm, light, this.scene, this.sun, this.fill); if (this.far) { const { lit } = this.far.land, { light: was } = this.far, is = this.falling(lit.value); is.setRGB(is.r / was.r, is.g / was.g, is.b / was.b); } this.heights.look(this.renderer, this.ice.root, camera.position, this.gradeHeight);
    this.snow.set(storm, quality); this.bursts.update(passed); this.water.update(camera.position, focus, passed, storm); this.dome.position.copy(camera.position); this.cloud.position.copy(camera.position);
    // In steps of its own squares, so the waves do not swim along with the camera.
    this.sea.position.set(Math.round(camera.position.x / 5) * 5, 0, Math.round(camera.position.z / 5) * 5);
    // In whole points of its map, or the edges of shadows crawl.
    this.shadow.follow({ x: focus.x, y: 0, z: focus.z }, light.sun, 90);
  }
  /** Something falls into the water. `size` is about that of what falls, in metres. */
  splash(x: number, y: number, z: number, size: number, ice = false) { this.bursts.add(x, y + swellAt(x, z, this.now), z, size, false, ice); this.water.splash(x, z, size); }
  /** Brings the sea to the present: where its ice is, and what moves in it. */
  flow() { this.water.flow(this.renderer); }
  /** Draws one picture, with everything that has to be drawn before it. */
  render(camera: PerspectiveCamera) {
    const { renderer, scene } = this; comb(renderer, camera, this.now, this.passed); this.around.follow(this.light); this.sky.veil?.update(renderer, this.sky.time.value); this.flow(); this.ice.grade(camera.position, 1); reflections.render(renderer, scene, camera, { lamps: [this.sun], hidden: [this.sea, this.farSea, this.snow.root, this.bursts.root, this.tracks.root] }); this.ice.grade(camera.position); if (this.snow.root.visible) this.snow.choose(renderer, camera); drawScene(renderer, scene, camera, null, { over: [this.snow.root, this.bursts.soft] });
  }
}
