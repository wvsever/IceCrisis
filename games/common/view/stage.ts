import { comb, FUR } from '../../../arctic-engine/creatures/simulated-fur.ts';
import { DirectionalLight, Group, HemisphereLight, Mesh, type Object3D, PerspectiveCamera, PlaneGeometry, RingGeometry, Scene, SphereGeometry, Vector3 } from 'three';
import { vec3 } from 'three/tsl';
import { type Node, PMREMGenerator, type WebGPURenderer } from 'three/webgpu';
import { NOISE } from '../../../arctic-engine/tsl/noise.ts';
import { drawScene, pictureOf } from '../../../arctic-engine/picture/picture.ts';
import { skyMaterial } from '../../../arctic-engine/sky/sky.ts';
import type { Air } from '../../../arctic-engine/effects/air.ts';
import { Bursts } from '../../../arctic-engine/effects/bursts.ts';
import { Heights } from '../../../arctic-engine/effects/heights.ts';
import { Snow } from '../../../arctic-engine/effects/snowfall.ts';
import type { Models } from './assets.ts';
import { finished, grey, hazeAt, toSun } from './finish.ts';
import { IceView, SHADE } from '../../../arctic-engine/ice/floes.ts';
import { Sea } from './sea.ts';
import { FINE, reflections } from './reflection.ts';
import { seaHeight, seaTime, swellAt } from './swell.ts';
import { weather } from '../../../arctic-engine/creatures/coat.ts';
import { Tracks } from './tracks.ts';
import { airy, around, setWeather, sight, veil } from './weather.ts';
import { across, along, gust, windGone, windSpeed, windWay } from './wind.ts';

/** What the snow and the spray know about this world. */
const airOver = (ice: Heights) => ({ time: seaTime, sun: toSun, white: vec3(airy as unknown as Node<'vec3'>), grey: vec3(grey as unknown as Node<'vec3'>), haze: hazeAt, heightOf: ice.at, wind: { way: windWay, speed: windSpeed, gone: windGone, along, across, gust } }) as unknown as Air;

/** Sky, light, sea, ice and snow: what both games have around their bears. */
export class Stage {
  readonly scene = new Scene(); readonly ice = new IceView(NOISE, swellAt); private readonly heights = new Heights(); private readonly air = airOver(this.heights); readonly snow = new Snow(this.air); readonly bursts = new Bursts(this.air); readonly scenery = new Group();
  private readonly sun = new DirectionalLight(0xffddb0, 3.7); private readonly fill = new HemisphereLight(0xc8e0f2, 0x6d97a8, 0.4); private readonly direction: Vector3; private readonly sky: ReturnType<typeof skyMaterial>; private readonly dome: Mesh; private readonly cloud = veil(); private readonly sea: Mesh;
  private readonly renderer: WebGPURenderer;
  /** What bears leave in the snow and in the air. */ readonly tracks: Tracks;
  readonly water: Sea;
  constructor(renderer: WebGPURenderer, direction: Vector3) {
    this.renderer = renderer; this.water = new Sea(renderer, NOISE);
    this.direction = direction.clone().normalize(); const { scene, sun } = this;
    FUR.on = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true; scene.fogNode = finished(); this.sky = skyMaterial(renderer, false, this.direction);
    const ball = new SphereGeometry(900, 40, 24), light = skyMaterial(renderer, true, this.direction), skies = new Scene(); skies.add(new Mesh(ball, light.material));
    const pmrem = new PMREMGenerator(renderer); scene.environment = pmrem.fromScene(skies, 0, 1, 2000).texture; pmrem.dispose(); light.material.dispose(); scene.environmentNode = around(scene.environment) as typeof scene.environmentNode;
    this.dome = new Mesh(ball, this.sky.material); this.dome.frustumCulled = false; this.dome.renderOrder = 0.45; this.dome.scale.setScalar(2);
    this.sea = new Mesh(new PlaneGeometry(1400, 1400, 280, 280), this.water.material); this.sea.rotation.x = -Math.PI / 2; this.sea.receiveShadow = true;
    // Water and sky come after everything solid, so no work goes into what is hidden behind ice and land.
    this.sea.renderOrder = 0.4;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 190 }); for (const layer of [0, FINE, SHADE]) sun.shadow.camera.layers.enable(layer);
    scene.add(this.dome, this.cloud, this.sea, sun, sun.target, this.fill, this.ice.root, this.snow.root, this.bursts.root, this.scenery);
    this.tracks = new Tracks(this.direction, this.water, !!pictureOf(renderer)?.parts.contact); scene.add(this.tracks.root);
  }
  /** Icebergs that stand still: x, z, size and turn of each. */
  bergs(models: Models, places: readonly (readonly [number, number, number, number])[]) {
    for (const [x, z, size, turn] of places) { const b = models.berg.clone(); b.position.set(x, -0.4, z); b.scale.setScalar(size); b.rotation.y = turn; b.traverse((o) => { if (o instanceof Mesh) o.castShadow = o.receiveShadow = true; }); this.scenery.add(b); }
  }
  /** Real land up to the horizon, in place of the icebergs. The sea then reaches further too, and the air is clear. */
  wide(land: Object3D, camera: PerspectiveCamera) {
    this.scenery.clear(); this.scenery.add(land); sight.land = true; const far = new Mesh(new RingGeometry(690, 13_000, 96, 6), this.sea.material); far.rotation.x = -Math.PI / 2; far.position.y = -0.2; this.scenery.add(far);
    this.dome.scale.setScalar(16); camera.near = 0.2; camera.far = 16_000; camera.updateProjectionMatrix();
  }
  /** Seconds in the world, and since the last picture, for the fur. */ private now = 0; private passed = 0;
  /** `storm` is 0 to 1. */
  update(seconds: number, passed: number, camera: PerspectiveCamera, focus: Vector3, storm: number, quality: number) {
    this.now = seconds; this.passed = passed;
    weather.storm = storm; seaTime.value = seconds; seaHeight.value = 1 + storm * storm * 2.2; camera.layers.enable(FINE);
    this.sky.time.value = seconds; setWeather(seconds, storm, this.direction, this.scene, this.sun, this.fill); this.ice.grade(null); this.heights.look(this.renderer, this.ice.root, camera.position);
    this.snow.set(storm, quality); this.bursts.update(passed); this.water.update(camera.position, focus, passed, storm); this.dome.position.copy(camera.position); this.cloud.position.copy(camera.position);
    // In steps of its own squares, so the waves do not swim along with the camera.
    this.sea.position.set(Math.round(camera.position.x / 5) * 5, 0, Math.round(camera.position.z / 5) * 5);
    // In steps as well, or the edges of shadows crawl.
    this.sun.target.position.set(Math.round(focus.x * 2) / 2, 0, Math.round(focus.z * 2) / 2); this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction, 90);
  }
  /** Something falls into the water. `size` is about that of what falls, in metres. */
  splash(x: number, y: number, z: number, size: number) { this.bursts.add(x, y, z, size); this.water.splash(x, z, size); }
  /** Brings the sea to the present: where its ice is, and what moves in it. */
  flow() { this.water.flow(this.renderer); }
  /** Draws one picture, with everything that has to be drawn before it. */
  render(camera: PerspectiveCamera) {
    const { renderer, scene } = this; comb(renderer, camera, this.now, this.passed); this.flow(); this.ice.grade(camera.position, 1); reflections.render(renderer, scene, camera, { lamps: [this.sun], hidden: [this.sea, this.snow.root, this.bursts.root, this.tracks.root] }); this.ice.grade(camera.position); drawScene(renderer, scene, camera);
  }
}
