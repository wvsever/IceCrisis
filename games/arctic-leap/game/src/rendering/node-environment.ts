import { Color, Mesh, type BufferGeometry, type Camera, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { GameSky, hasOpenSky } from './game-sky';
import { NightIllumination } from './night-illumination';
import { TRACK_SIZE } from './compute-bytes';
import { atmosphereTime } from './atmosphere-time';
import type { Vec3 } from '../simulation/math';
import { Contact } from './contact';
import { DAYLIGHT, type LightProfile } from './light';
import type { NodeOcean } from './ocean-node';
import { createOceanWaveMaterial } from './ocean-wave-material';
import { selectOceanFloes, type OceanFloeSelection, type VisualOceanFloe } from './ocean-floe-selection';
import type { FloeModel } from '../simulation/shapes';
import { createOceanReflection, type OceanReflection } from './ocean-reflection';
import { NodeReflectionScene } from './node-reflection-scene';
import type { Quality } from './quality';
import { SnowNodeMaterials } from './snow-node';
import { ReliefPrints } from '../../../../../arctic-engine/ice/relief-prints.ts';
import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';
import { StableSunShadow } from '../../../../../arctic-engine/light/stable-sun-shadow.ts';
import { colourBelowSky, createDaylightFog, createDaylightSun, createNodeSky, createNodeSkyLight, skyAboveWater, useNodeFilm } from './webgpu-lighting';

/** Shared node-renderer environment composition. The scene owner still owns
 * simulation projection, camera, model instances, geometry, animation and effects.
 * Water geometry must already be horizontal, centered at its local origin. */
export class NodeEnvironment {
  private readonly releases: (() => void)[] = [];
  private readonly water: {
    mesh: Mesh; setTime?: (seconds: number) => void;
    setIceEdges?: ReturnType<typeof createOceanWaveMaterial>['setIceEdges']; setSubmergedIce?: ReturnType<typeof createOceanWaveMaterial>['setSubmergedIce'];
  };
  private readonly oceanFloes: readonly VisualOceanFloe[];
  private readonly quality: Quality;
  private oceanSelection: OceanFloeSelection = { edges: [], indices: [], section: null };
  get oceanDiagnostics() { return this.oceanSelection; }
  private readonly reflection: OceanReflection | null = null;
  private readonly reflectionScene?: NodeReflectionScene;
  private readonly nightIllumination?: NightIllumination;
  readonly sky: Mesh;
  private readonly engineSky?: GameSky;
  private readonly sun;
  private readonly tracking;
  private readonly contact;
  private readonly snow;
  /** Tracks in the snow of the game's floes. */
  readonly tracks?: ReliefPrints;
  private disposed = false;

  constructor(
    scene: Scene, private readonly renderer: WebGPURenderer, waterGeometry: BufferGeometry,
    floes: readonly Object3D[], private readonly bear: Object3D, seed: number,
    quality: Quality, private readonly profile: LightProfile = DAYLIGHT,
    floeModels?: readonly FloeModel[],
    /** Water of the game, instead of the plain waves. It is moved and disposed here, its mirror image and floes are up to the caller. */
    ocean?: NodeOcean,
    /** For tracks in the snow; without it the snow stays untrodden. */
    compute?: NativeCompute,
  ) {
    if (floeModels && floeModels.length !== floes.length) throw Error('Ocean floe identity count mismatch');
    this.quality = quality;
    this.oceanFloes = floeModels ? floes.map((root, index) => ({ root, model: floeModels[index]! })) : [];
    try {
      useNodeFilm(renderer, profile);
      renderer.shadowMap.enabled = true;
      if (ocean) {
        this.water = { mesh: ocean.mesh };
        this.releases.push(() => ocean.dispose());
      } else {
        this.reflection = createOceanReflection(quality.name, 1, 1);
        if (this.reflection) this.releases.push(() => this.reflection!.dispose());
        const { material, ...setters } = createOceanWaveMaterial(quality.name, profile, {
          ...(this.reflection ? { reflection: this.reflection } : {}),
          iceEdges: this.oceanFloes.length > 0,
          submergedIce: this.oceanFloes.length > 0 && quality.name !== 'low',
        });
        this.water = { mesh: new Mesh(waterGeometry, material), ...setters };
        this.water.mesh.frustumCulled = false;
        this.releases.push(() => { this.water.mesh.removeFromParent(); material.dispose(); });
      }
      // Below the horizon the sky has one colour. The picture starts with it, so that nothing has to be drawn there before the water.
      if (hasOpenSky(profile)) {
        const sky = this.engineSky = new GameSky(renderer, profile, skyAboveWater());
        this.sky = sky.mesh;
        this.releases.push(() => sky.dispose());
      } else {
        const sky = this.sky = createNodeSky(quality.cloudDetail, profile);
        sky.geometry.dispose();
        sky.geometry = skyAboveWater();
        this.releases.push(() => { sky.removeFromParent(); sky.geometry.dispose(); sky.material.dispose(); });
      }
      if (profile.night) {
        const night = new NightIllumination(profile.night);
        this.nightIllumination = night;
        scene.add(night.group);
        this.releases.push(() => night.dispose());
      }
      const environment = createNodeSkyLight(renderer, quality.cloudDetail, profile);
      const oldEnvironment = scene.environment;
      scene.environment = environment.texture;
      this.releases.push(() => {
        if (scene.environment === environment.texture) scene.environment = oldEnvironment;
        environment.dispose();
      });
      const oldClear = renderer.getClearColor(new Color()), oldAlpha = renderer.getClearAlpha();
      renderer.setClearColor(colourBelowSky(profile), 1);
      this.releases.push(() => renderer.setClearColor(oldClear, oldAlpha));
      const oldFog = scene.fogNode;
      // Preserve the existing low-quality and neutral inspection fog graphs.
      const fog = createDaylightFog(profile, undefined, quality.name !== 'low');
      scene.fogNode = fog;
      this.releases.push(() => { if (scene.fogNode === fog) scene.fogNode = oldFog; });
      this.sun = createDaylightSun(quality, profile);
      // The shadows are drawn once per picture and shared with the mirror image.
      this.sun.shadow.autoUpdate = false;
      this.tracking = new StableSunShadow(this.sun, profile.sun.shadowFilterScale);
      this.releases.push(() => {
        this.sun.removeFromParent(); this.sun.target.removeFromParent(); this.sun.shadow.dispose();
      });
      this.contact = new Contact(bear);
      if (compute) { const tracks = this.tracks = new ReliefPrints(compute, floes.length, TRACK_SIZE[quality.name]); this.releases.push(() => tracks.dispose()); }
      this.snow = new SnowNodeMaterials(floes, seed, this.contact, quality.name, {}, this.tracks, profile);
      this.releases.push(() => this.snow.dispose());
      scene.add(this.water.mesh, this.sky, this.sun, this.sun.target);
      if (this.reflection) {
        this.reflectionScene = new NodeReflectionScene(scene, this.sky, this.sun);
        this.releases.push(() => this.reflectionScene!.dispose());
      }
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  /** Authoritative transforms have already been applied by the scene owner.
   * Presentation time is supplied by the existing fixed-step simulation. */
  update(time: number, anchor: Vec3, camera: Camera, supportTop: number | null,
    higher?: ((x: number, z: number) => number) | null, over?: ((x: number, z: number) => number) | null, reducedMotion = false) {
    if (this.disposed) throw new Error('Node environment has been disposed');
    this.water.mesh.position.set(anchor.x, 0, anchor.z);
    this.water.setTime?.(time);
    if (this.water.setIceEdges) {
      this.oceanSelection = selectOceanFloes(this.oceanFloes, anchor, this.quality.name);
      this.water.setIceEdges(this.oceanSelection.edges);
      this.water.setSubmergedIce?.(this.oceanSelection.section);
    }
    this.sky.position.copy(camera.position);
    const still = atmosphereTime(time, reducedMotion);
    this.engineSky?.update(still);
    this.nightIllumination?.update(still, camera);
    this.tracking.follow(anchor, this.profile.sun.direction);
    this.sun.shadow.needsUpdate = true;
    this.contact.update(this.bear, supportTop, higher, over);
    this.snow.updateContact();
    this.tracks?.update(time);
    this.snow.updateWaterline(time, anchor.x, anchor.z);
  }

  /** Explicit static sources only. Low quality owns no reflection scene or target. */
  addReflectionSources(sources: readonly Object3D[], excluded?: Object3D) { this.reflectionScene?.add(sources, excluded); }

  resizeReflection(width: number, height: number) { this.reflection?.resize(Math.max(1, width), Math.max(1, height)); }

  reflect(camera: PerspectiveCamera): boolean {
    if (this.disposed || !this.reflection || !this.reflectionScene) return false;
    this.reflectionScene.update(camera, this.sun);
    return this.reflection.render(this.renderer, this.reflectionScene.scene, camera);
  }

  get shadowTracking() { return this.tracking.diagnostics(); }

  get reflectionDiagnostics() {
    return this.reflection && this.reflectionScene ? {
      dimensions: this.reflection.dimensions, passes: this.reflection.passes, ...this.reflectionScene.diagnostics,
    } : null;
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
