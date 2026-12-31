import { DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, PlaneGeometry, Scene, SphereGeometry, Vector3 } from 'three';
import { PMREMGenerator, type WebGPURenderer } from 'three/webgpu';
import { NOISE } from '../../ice-race/src/view/noise.ts';
import { skyMaterial } from '../../ice-race/src/view/sky.ts';
import type { Models } from './assets.ts';
import { Bursts, Snow } from './drops.ts';
import { finished } from './finish.ts';
import { seeGround } from './ground.ts';
import { IceView } from './ice.ts';
import { seaTime } from './swell.ts';
import { waterMaterial } from './water.ts';
import { around, setWeather, veil } from './weather.ts';

/** Sky, light, sea, ice and snow: what both games have around their bears. */
export class Stage {
  readonly scene = new Scene(); readonly ice = new IceView(NOISE); readonly snow = new Snow(); readonly bursts = new Bursts(); readonly scenery = new Group();
  private readonly sun = new DirectionalLight(0xffe0b8, 3.1); private readonly fill = new HemisphereLight(0xc8e0f2, 0x6d97a8, 0.75); private readonly direction: Vector3; private readonly sky: ReturnType<typeof skyMaterial>; private readonly dome: Mesh; private readonly cloud = veil(); private readonly sea: Mesh; private readonly renderer: WebGPURenderer;
  constructor(renderer: WebGPURenderer, direction: Vector3) {
    this.direction = direction.clone().normalize(); this.renderer = renderer; const { scene, sun } = this;
    scene.fogNode = finished(); this.sky = skyMaterial(renderer, false, this.direction);
    const ball = new SphereGeometry(900, 40, 24), light = skyMaterial(renderer, true, this.direction), skies = new Scene(); skies.add(new Mesh(ball, light.material));
    const pmrem = new PMREMGenerator(renderer); scene.environment = pmrem.fromScene(skies, 0, 1, 2000).texture; pmrem.dispose(); light.material.dispose(); scene.environmentNode = around(scene.environment) as typeof scene.environmentNode;
    this.dome = new Mesh(ball, this.sky.material); this.dome.frustumCulled = false; this.dome.renderOrder = -1;
    this.sea = new Mesh(new PlaneGeometry(1400, 1400, 280, 280), waterMaterial(NOISE)); this.sea.rotation.x = -Math.PI / 2; this.sea.receiveShadow = true;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 190 });
    scene.add(this.dome, this.cloud, this.sea, sun, sun.target, this.fill, this.ice.root, this.snow.root, this.bursts.root, this.scenery);
  }
  /** Icebergs that stand still: x, z, size and turn of each. */
  bergs(models: Models, places: readonly (readonly [number, number, number, number])[]) {
    for (const [x, z, size, turn] of places) { const b = models.berg.clone(); b.position.set(x, -0.4, z); b.scale.setScalar(size); b.rotation.y = turn; b.traverse((o) => { if (o instanceof Mesh) o.castShadow = o.receiveShadow = true; }); this.scenery.add(b); }
  }
  /** `storm` is 0 to 1. */
  update(seconds: number, passed: number, camera: PerspectiveCamera, focus: Vector3, storm: number, quality: number) {
    seaTime.value = seconds; this.sky.time.value = seconds; setWeather(seconds, storm, this.direction, this.scene, this.sun, this.fill); seeGround(this.renderer, this.ice.root, camera.position);
    this.snow.set(storm, quality); this.bursts.update(passed); this.dome.position.copy(camera.position); this.cloud.position.copy(camera.position);
    // In steps of its own squares, so the waves do not swim along with the camera.
    this.sea.position.set(Math.round(camera.position.x / 5) * 5, 0, Math.round(camera.position.z / 5) * 5);
    // In steps as well, or the edges of shadows crawl.
    this.sun.target.position.set(Math.round(focus.x * 2) / 2, 0, Math.round(focus.z * 2) / 2); this.sun.position.copy(this.sun.target.position).addScaledVector(this.direction, 90);
  }
}
