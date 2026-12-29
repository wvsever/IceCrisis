import { Mesh, type BufferGeometry, type Camera, type Object3D, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { Vec3 } from '../simulation/math';
import { Contact } from './contact';
import { DAYLIGHT, type LightProfile } from './light';
import type { NodeOcean } from './ocean-node';
import { createOceanWaveMaterial } from './ocean-wave-material';
import type { Quality } from './quality';
import { SnowNodeMaterials } from './snow-node';
import { StableSunShadow } from './stable-sun-shadow';
import { createDaylightFog, createDaylightSun, createNodeSky, createNodeSkyLight, useNodeFilm } from './webgpu-lighting';

/** Shared node-renderer environment composition. The scene owner still owns
 * simulation projection, camera, model instances, geometry, animation and effects.
 * Water geometry must already be horizontal, centered at its local origin. */
export class NodeEnvironment {
  private readonly releases: (() => void)[] = [];
  private readonly water: { mesh: Mesh; setTime: ((seconds: number) => void) | null };
  readonly sky;
  private readonly sun;
  private readonly tracking;
  private readonly contact;
  private readonly snow;
  private disposed = false;

  constructor(
    scene: Scene, renderer: WebGPURenderer, waterGeometry: BufferGeometry,
    floes: readonly Object3D[], private readonly bear: Object3D, seed: number,
    quality: Quality, private readonly profile: LightProfile = DAYLIGHT,
    /** Water of the game, instead of the plain waves. It is moved and disposed here, its mirror image and floes are up to the caller. */
    ocean?: NodeOcean,
  ) {
    try {
      useNodeFilm(renderer, profile);
      renderer.shadowMap.enabled = true;
      if (ocean) {
        this.water = { mesh: ocean.mesh, setTime: null };
        this.releases.push(() => ocean.dispose());
      } else {
        const waves = createOceanWaveMaterial(quality.name, profile);
        this.water = { mesh: new Mesh(waterGeometry, waves.material), setTime: waves.setTime };
        this.water.mesh.frustumCulled = false;
        this.releases.push(() => { this.water.mesh.removeFromParent(); waves.material.dispose(); });
      }
      this.sky = createNodeSky(quality.cloudDetail, profile);
      this.releases.push(() => { this.sky.removeFromParent(); this.sky.geometry.dispose(); this.sky.material.dispose(); });
      const environment = createNodeSkyLight(renderer, quality.cloudDetail, profile);
      const oldEnvironment = scene.environment;
      scene.environment = environment.texture;
      this.releases.push(() => {
        if (scene.environment === environment.texture) scene.environment = oldEnvironment;
        environment.dispose();
      });
      const oldFog = scene.fogNode;
      const fog = createDaylightFog(profile);
      scene.fogNode = fog;
      this.releases.push(() => { if (scene.fogNode === fog) scene.fogNode = oldFog; });
      this.sun = createDaylightSun(quality, profile);
      // The shadows are drawn once per picture and shared with the mirror image.
      this.sun.shadow.autoUpdate = false;
      this.tracking = new StableSunShadow(this.sun);
      this.releases.push(() => {
        this.sun.removeFromParent(); this.sun.target.removeFromParent(); this.sun.shadow.dispose();
      });
      this.contact = new Contact(bear);
      this.snow = new SnowNodeMaterials(floes, seed, this.contact, quality.name);
      this.releases.push(() => this.snow.dispose());
      scene.add(this.water.mesh, this.sky, this.sun, this.sun.target);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  /** Authoritative transforms have already been applied by the scene owner.
   * Presentation time is supplied by the existing fixed-step simulation. */
  update(time: number, anchor: Vec3, camera: Camera, supportTop: number | null,
    higher?: ((x: number, z: number) => number) | null, over?: ((x: number, z: number) => number) | null) {
    if (this.disposed) throw new Error('Node environment has been disposed');
    this.water.mesh.position.set(anchor.x, 0, anchor.z);
    this.water.setTime?.(time);
    this.sky.position.copy(camera.position);
    this.tracking.follow(anchor, this.profile.sun.direction);
    this.sun.shadow.needsUpdate = true;
    this.contact.update(this.bear, supportTop, higher, over);
    this.snow.updateContact();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const failures: unknown[] = [];
    for (const release of this.releases.reverse()) {
      try { release(); } catch (error) { failures.push(error); }
    }
    this.releases.length = 0;
    if (failures.length) throw new AggregateError(failures, 'Node environment disposal failed');
  }
}
