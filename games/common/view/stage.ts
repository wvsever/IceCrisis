import { BackSide, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry, Vector3 } from 'three';
import { uniform, vec4 } from 'three/tsl';
import { NodeMaterial, PMREMGenerator, type Node, type WebGPURenderer } from 'three/webgpu';
import { NOISE } from '../../ice-race/src/view/noise.ts';
import { skyMaterial } from '../../ice-race/src/view/sky.ts';
import type { Models } from './assets.ts';
import { Bursts, Snow } from './drops.ts';
import { finished, haze, hazeColor } from './finish.ts';
import { IceView } from './ice.ts';
import { FINE, Reflection } from './reflection.ts';
import { Shore } from './shore.ts';
import { seaHeight, seaTime } from './swell.ts';
import { weather } from './coat.ts';
import { Tracks } from './tracks.ts';
import { waterMaterial, wind } from './water.ts';

/** Sky, light, sea, ice and snow: what both games have around their bears. */
export class Stage {
  readonly scene = new Scene(); readonly ice = new IceView(NOISE); readonly snow = new Snow(); readonly bursts = new Bursts(); readonly scenery = new Group();
  private readonly sun = new DirectionalLight(0xffddb0, 3.7); private readonly fill = new HemisphereLight(0xc8e0f2, 0x6d97a8, 0.4); private readonly direction: Vector3; private readonly sky: ReturnType<typeof skyMaterial>; private readonly dome: Mesh; private readonly cloud: Mesh; private readonly grey = uniform(0); private readonly sea: Mesh;
  /** Where the ice is, for the water. */ readonly shore = new Shore(); private readonly reflection = new Reflection(); private readonly renderer: WebGPURenderer;
  /** What bears leave in the snow and in the air. */ readonly tracks: Tracks;
  constructor(renderer: WebGPURenderer, direction: Vector3) {
    this.renderer = renderer;
    this.direction = direction.clone().normalize(); const { scene, sun } = this;
    scene.fogNode = finished(); this.sky = skyMaterial(renderer, false, this.direction);
    const ball = new SphereGeometry(900, 40, 24), light = skyMaterial(renderer, true, this.direction), skies = new Scene(); skies.add(new Mesh(ball, light.material));
    const pmrem = new PMREMGenerator(renderer); scene.environment = pmrem.fromScene(skies, 0, 1, 2000).texture; pmrem.dispose(); light.material.dispose();
    this.dome = new Mesh(ball, this.sky.material); this.dome.frustumCulled = false; this.dome.renderOrder = 0.45; this.dome.scale.setScalar(2);
    // Cloud that closes in with the storm, in the colour of the haze.
    const veil = new NodeMaterial(); veil.side = BackSide; veil.transparent = true; veil.depthWrite = false; veil.fog = false; veil.fragmentNode = vec4(hazeColor, this.grey as unknown as Node<'float'>);
    this.cloud = new Mesh(ball, veil); this.cloud.scale.setScalar(0.97); this.cloud.frustumCulled = false; this.cloud.renderOrder = -1;
    this.sea = new Mesh(new PlaneGeometry(1400, 1400, 280, 280), waterMaterial(NOISE)); this.sea.rotation.x = -Math.PI / 2; this.sea.receiveShadow = true;
    // Water and sky come after everything solid, so no work goes into what is hidden behind ice and land.
    this.sea.renderOrder = 0.4;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 190 });
    scene.add(this.dome, this.cloud, this.sea, sun, sun.target, this.fill, this.ice.root, this.snow.sprite, this.bursts.root, this.scenery);
    this.tracks = new Tracks(this.direction); scene.add(this.tracks.root);
  }
  /** Icebergs that stand still: x, z, size and turn of each. */
  bergs(models: Models, places: readonly (readonly [number, number, number, number])[]) {
    for (const [x, z, size, turn] of places) { const b = models.berg.clone(); b.position.set(x, -0.4, z); b.scale.setScalar(size); b.rotation.y = turn; b.traverse((o) => { if (o instanceof Mesh) o.castShadow = o.receiveShadow = true; }); this.scenery.add(b); }
  }
  /** `storm` is 0 to 1. */
  update(seconds: number, passed: number, camera: PerspectiveCamera, focus: Vector3, storm: number, quality: number) {
    weather.storm = storm;
    seaTime.value = seconds; seaHeight.value = 1 + storm * storm * 2.2; wind.value = storm; camera.layers.enable(FINE); this.sky.time.value = seconds; haze.value = 0.0022 + storm * storm * 0.013;
    this.sun.intensity = 3.7 - storm * 2.8; this.fill.intensity = 0.4 + storm * 0.85; this.snow.set(storm, quality); this.bursts.update(passed); this.dome.position.copy(camera.position); this.cloud.position.copy(camera.position); this.grey.value = Math.min(0.96, storm * 1.15);
    // In steps of its own squares, so the waves do not swim along with the camera.
    this.sea.position.set(Math.round(camera.position.x / 5) * 5, 0, Math.round(camera.position.z / 5) * 5);
    // In steps as well, or the edges of shadows crawl.
    this.sun.target.position.set(Math.round(focus.x * 2) / 2, 0, Math.round(focus.z * 2) / 2); this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction, 90);
  }
  /** Draws one picture, with everything that has to be drawn before it. */
  render(camera: PerspectiveCamera) {
    const { renderer, scene } = this; this.shore.draw(renderer); this.reflection.render(renderer, scene, camera, this.sun, [this.sea, this.snow.sprite, this.bursts.root, this.tracks.root]); renderer.render(scene, camera);
  }
}
