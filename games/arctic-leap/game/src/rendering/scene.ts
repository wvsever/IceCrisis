import {
  Box3, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, DirectionalLight, Fog, Group, HemisphereLight, 
  LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial, Object3D, Quaternion, Scene,
  Vector3, type PerspectiveCamera,
} from 'three';
import type { AssetLibrary } from '../assets/loader';
import { observeDecodedBear, prepareBearFurEvidence } from '../assets/bear-provenance';
import { observeSceneAssets } from '../assets/scene-asset-provenance';
import { SceneResourceCleanup } from './resource-cleanup';
import { groundSpeed, sampleGroundStride } from '../feedback/moments';
import { CameraObstacles, CameraObstruction } from '../camera/obstruction';
import { CameraEvidence, measureCamera } from '../camera/evidence';
import { diagnosticCamera } from '../camera/diagnostic-camera';
import type { DiagnosticView } from '../camera/diagnostic-view';
import { DiagnosticIsolation } from './diagnostic-isolation';
import type { DiagnosticSurface, DiagnosticPose, DiagnosticEnvironment } from '../camera/diagnostic-presentation';
import { BearPoseDiagnostics, poseMeasurements } from './diagnostic-bear-pose';
import { inspectBareBear, observeDiagnosticSurface } from './diagnostic-bear-surface';
import { BEAR, CATCH, DT, RECOVERY } from '../simulation/constants';
import { fishPose, floePose, toLocal, type Course, type FloePose } from '../simulation/course';
import { clamp, lerp, wrapAngle, type Vec3 } from '../simulation/math';
import { BEAR_CAPSULE, edgeInfo, FLOE_SHAPES } from '../simulation/shapes';
import { mouthOf, type Bear, type GameState, type JumpPrediction } from '../simulation/simulation';
import { sampleAnimationFrame, type AnimationFrame } from './animation-evidence';
import { BearAnimation, climbLead, FishAnimation, flightPitch, smoothFlightPitch, type BearAnimationSnapshot } from './animation';
import { Cues } from './cues';
import { Effects } from './effects';
import { Afloat } from './bear-afloat';
import { BearBody } from '../../../../../arctic-engine/creatures/body.ts';
import { BearLook } from '../../../../../arctic-engine/creatures/look.ts';
import { PawLevel } from '../../../../../arctic-engine/creatures/paw-level.ts';
import { Shake } from '../../../../../arctic-engine/creatures/shake.ts';
import { Springs } from '../../../../../arctic-engine/creatures/springs.ts';
import { FishDodge, gulp, leapHeight, lowered, wriggle } from './fish-dodge';
import { fishVisualHeading, fishFallbackPitch } from './fish-motion';
import { Fur, layersAsked, type Picture } from './fur';
import { CoatHistory, type CoatHistorySnapshot } from '../../../../../arctic-engine/creatures/fur-weather.ts';
import { Detail, SUBMERGED, hideFish } from './lod';
import { Ocean, surface, swellAt } from './ocean';
import { swimWake } from './swim-wake';
import type { Quality } from './quality';
import { Scenery } from './scenery';
import type { Backdrop } from './backdrop';
import { Contact } from './contact';
import { useFilm } from './film';
import { Snow } from './snow';
import { SnowLevel, pawAbove, snowUnder, weightOnIce } from './snow-level';
import { AURORA_STEPS, auroraGlow } from './aurora';
import { fishWaterLight } from './moonlit-fish';
import { Sharpness } from './sharpness';
import { createSky, skyLight } from './sky';
import { snowLight, DAYLIGHT, markShare, type LightProfile } from './light';
import { bearSnowBounceTarget, estimateBearSnowCoverage, smoothBearSnowBounce, type BearLightingFrame } from './bear-snow-bounce';
import { Stats } from './stats';
import { StableSunShadow } from './stable-sun-shadow';
import { LegacyGraphics, renderPasses } from './graphics';
import { drawnIn, initializeTextures, shadersReady, startShaders, texturesOf, type TexturePreparationReport } from './prepare';
import type { WebGPUGraphics } from './webgpu-graphics';
import type { NodeEnvironment } from './node-environment';
import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';
import type { NodeOcean } from './ocean-node';
import type { ReliefPrints } from '../../../../../arctic-engine/ice/relief-prints.ts';
import { NodeStats } from './node-stats';
import type { NodePresentation } from './node-presentation';
import type { NodeScene } from './node-scene';

/** Seconds until a bear that falls in rides the swell, and until one that climbs out has left it. */
const FLOAT = 0.3;

/** How deep the paws press into the snow, in metres. Visual only. */
const SINK = 0.022;

/** A bear in the water cannot catch, so the rings that announce fish fade by this share, in this many seconds. */
const RESTING = 0.75, REST = 0.3;

/** Same-session, CPU-only presentation continuity. No native GPU resources. */
export interface SceneRecoveryHistory {
  coat: CoatHistorySnapshot;
  bearAnimation: BearAnimationSnapshot | null;
  afloat: number; afloatCues: number; sunk: number; raised: number;
  stride: number; lean: number; bounce: number | undefined;
  cameraLanding: Vec3 | null;
  obstruction: number;
  water: ReturnType<Afloat['snapshot']>;
  cues: ReturnType<Cues['snapshot']>;
  tracks?: ReturnType<ReliefPrints['snapshot']>;
}

/** Draws a game state. Reads the simulation, never changes it. */
export class SceneView {
  readonly graphics: LegacyGraphics | WebGPUGraphics;
  private readonly nodeEnvironment?: NodeEnvironment;
  private readonly nodeWater?: BufferGeometry;
  private readonly nodeOcean?: NodeOcean;
  /** The one compute service of this session: snow, water and particles share its budget. */
  private readonly nodeCompute?: NativeCompute;
  private disposed = false;
  private preparationReport?: TexturePreparationReport;
  /** CPU-side WebGL startup preparation; not a native GPU timing receipt. */
  get texturePreparation(): Readonly<TexturePreparationReport> | undefined { return this.preparationReport; }
  private readonly nodePresentation?: NodePresentation;
  get nodeFrameStage() { return this.nodePresentation?.stage; }
  get nodePresentedFrames() { return this.nodePresentation?.completedFrames; }
  private readonly scene = new Scene();
  private readonly bear: Object3D;
  private readonly parts: Record<string, Object3D> = {};
  /** Null for a bear without hair data. */
  private readonly fur: Fur | null;
  private readonly hiddenDiagnosticLocks: readonly Mesh[];
  private readonly poseDiagnostics: BearPoseDiagnostics | null;
  private readonly isolation: DiagnosticIsolation | null;
  private readonly bearDetailIndex: number;
  private batchPose: { tick: number; yaw: number; aspect: number; landing: Vec3 | null;
    supportTop: number | null; higher: ((x: number, z: number) => number) | null } | null = null;
  private readonly springs: Springs;
  private readonly contact: Contact;
  private readonly snow?: Snow;
  /** Smoothed cosmetic lower-hemisphere snow contribution. */
  private bounce: number | undefined;
  private presentedBearLighting: BearLightingFrame | null = null;
  private presentedAnimation: AnimationFrame | null = null;
  private readonly ground: Color;
  private readonly shake: Shake;
  private readonly weathering = new CoatHistory();
  private readonly floes: Object3D[];
  private readonly fish: Object3D[];
  private readonly cues: Cues;
  private readonly sun?: DirectionalLight;
  /** Light of the aurora on ice and fur (legacy backend only). */
  private readonly glow: HemisphereLight | null = null;
  private readonly behind: DirectionalLight | null = null;
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly sunTracking?: StableSunShadow;
  private readonly light?: ReturnType<typeof skyLight>;
  private readonly ocean?: Ocean;
  private readonly detail: Detail;
  /** Present only with `?debug`. */
  readonly stats: Stats | NodeStats | null;
  private readonly sky?: ReturnType<typeof createSky>;
  private readonly scenery: Scenery;
  private readonly cameraObstacles: CameraObstacles;
  private readonly cameraObstruction = new CameraObstruction();
  private readonly cameraEvidence?: CameraEvidence;
  private cameraLanding: Vec3 | null = null;
  cameraReport() { return this.cameraEvidence?.snapshot() ?? null; }
  async bearProvenanceReport() {
    if (!this.cameraEvidence || this.disposed || this.bear.parent !== this.scene) return null;
    const presented = this.cameraEvidence.snapshot().latest;
    if (!presented) return null;
    await prepareBearFurEvidence(this.bear);
    if (this.disposed || this.bear.parent !== this.scene || this.cameraEvidence.snapshot().latest?.tick !== presented.tick)
      throw Error('Bear presentation changed while awaiting provenance');
    const instance = observeDecodedBear(this.bear, this.fur?.shell);
    if (!instance) return null;
    const sceneAssets = observeSceneAssets(this.scene, [
      { root: this.bear, id: 'polar-bear-cub' },
      ...this.floes.map((root, index) => ({ root, id: this.course.floes[index]!.model })),
      ...this.fish.map(root => ({ root, id: 'arctic-fish' as const })),
      ...this.scenery.icebergs.map(root => ({ root, id: 'iceberg' as const })),
    ]);
    // Read readiness from the actual backend, not requested settings. The
    // browser harness drains WebGL work; native presentation already awaits
    // queue completion. CPU texture-init counts are not GPU storage proof.
    const preparation = this.preparationReport;
    const programs = this.graphics instanceof LegacyGraphics ?
      this.graphics.legacy.info.programs as unknown as { isReady(): boolean }[] | null : null;
    const readiness = this.graphics instanceof LegacyGraphics ?
      { backend: 'webgl2' as const, texturePreparation: preparation ? {
        distinctTextures: preparation.distinctTextures, initialized: preparation.initialized, interrupted: preparation.interrupted,
      } : null, programs: programs ? { count: programs.length, ready: programs.filter(program => program.isReady()).length } : null } :
      { backend: 'webgpu' as const, stage: this.nodePresentation?.stage ?? null, completedFrames: this.nodePresentation?.completedFrames ?? 0 };
    return { tick: presented.tick, instance, coat: this.fur?.drawn() ?? null, surface: this.diagnosticSurface, sceneAssets, readiness };
  }
  bearLightingReport() { return this.presentedBearLighting ? structuredClone(this.presentedBearLighting) : null; }
  animationReport() { return this.presentedAnimation ? structuredClone(this.presentedAnimation) : null; }
  readonly effects: Effects;
  private readonly collision = new Group();
  private readonly capsule: Mesh;
  /** Present for factory models; temporary shapes are posed directly. */
  private readonly bearClips: BearAnimation | null;
  private readonly fishClips: (FishAnimation | null)[];
  private stride = 0;
  private lean = 0;
  /** How far the bear rides the swell: 1 while it swims, 0 on ice and in the air. */
  private afloat = 0;
  /** 1 while the bear is in the water, where the rings of the fish are of no use. */
  private afloatCues = 0;
  private sunk = 0;
  /** The visible snow under the bear against the flat top that the game uses, in metres. */
  private raised = 0;
  private readonly sharpness = new Sharpness();
  /** The size of the pictures has to change before the next one. */
  private resizing = false;
  private readonly paws: PawLevel;
  private readonly water = new Afloat();
  private readonly levels = new Map<string, SnowLevel>();
  private readonly held = { fish: -1, since: 0, until: 0, from: new Vector3(), turn: new Quaternion() };
  private readonly body: BearBody;
  private readonly look: BearLook;
  private readonly dodges: FishDodge[];
  private readonly heights: number[];

  constructor(container: HTMLElement, assets: AssetLibrary, private readonly course: Course, private readonly quality: Quality, debug = false, private readonly profile: LightProfile = DAYLIGHT, native?: { graphics: WebGPUGraphics; parts: NodeScene }, private readonly diagnosticView?: DiagnosticView, private readonly diagnosticSurface: DiagnosticSurface = 'coat', diagnosticPose?: DiagnosticPose, diagnosticEnvironment?: DiagnosticEnvironment, private readonly cameraBatch = false, backdrop?: Backdrop | null, private readonly cameraSequence = false) {
    const nodes = native?.graphics, parts = native?.parts;
    this.graphics = nodes ?? new LegacyGraphics(container, debug);
    if (debug) this.cameraEvidence = new CameraEvidence();
    const renderer = this.graphics instanceof LegacyGraphics ? this.graphics.legacy : null;
    if (renderer) {
      renderer.shadowMap.enabled = true;
  
      useFilm(renderer, profile);
      // The shadows are drawn once per frame and shared with the reflection.
      renderer.shadowMap.autoUpdate = false;
  
      this.light = skyLight(renderer, quality.cloudDetail, profile);
      this.scene.environment = this.light.texture;
      this.scene.fog = new Fog(profile.haze, 40, 420);
      this.sun = new DirectionalLight(profile.sun.color, profile.sun.intensity);
      this.scene.add(this.sun, this.sun.target);
      if (profile.night) this.scene.add(this.glow = new HemisphereLight(profile.night.glow.color, 0x04100c, 0), this.behind = new DirectionalLight(0xe4e8ff, 0), this.behind.target);
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
      Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
      // Just enough for one step of the shadow map, or the shadow of a paw starts beside it.
      this.sun.shadow.normalBias = (32 / quality.shadowSize) * 1.5;
      this.sun.shadow.bias = -0.0001;
      this.sun.shadow.camera.updateProjectionMatrix();
      this.sunTracking = new StableSunShadow(this.sun);
  
      this.ocean = new Ocean(course, quality, profile);
      this.sky = createSky(quality.cloudDetail, profile, true, AURORA_STEPS[quality.name]);
      this.scene.add(this.ocean.mesh, this.sky);
    } else {
      container.append(this.graphics.canvas);
      if (nodes && parts) {
        // Only the forced WebGL backend of the test bench has no compute: it draws the simpler materials.
        this.nodeCompute = nodes.computeArchitecture?.(parts.COMPUTE_BYTES);
        this.nodePresentation = new parts.NodePresentation(nodes);
        this.nodePresentation.onResolutionChange = () => this.sharpness.resetMeasurements();
        this.nodePresentation.onTime = (time, begun) => {
          if (this.cameraBatch) return false;
          const changed = this.sharpness.measured(time, performance.now(), begun);
          this.resizing = changed || this.resizing;
          return changed;
        };
      }
    }

    this.floes = course.floes.map((f) => assets.create(f.model));
    // Before anything is put on the floes.
    course.floes.forEach((f, i) => { if (!this.levels.has(f.model)) this.levels.set(f.model, new SnowLevel(this.floes[i]!)); });
    this.fish = course.fish.map(() => assets.create('arctic-fish'));
    this.bear = assets.create('polar-bear-cub');
    this.bear.traverse((o) => { if (o.name) this.parts[o.name] = o; });
    this.bearClips = this.bear.animations.length ? new BearAnimation(this.bear) : null;
    if (diagnosticPose && (!diagnosticView || !this.bearClips || (diagnosticPose === 'skeleton' && !renderer)))
      throw Error('Unsupported diagnostic pose presentation');
    this.poseDiagnostics = diagnosticPose ? new BearPoseDiagnostics(this.bear, diagnosticPose) : null;
    if (this.poseDiagnostics?.overlay) this.scene.add(this.poseDiagnostics.overlay);
    if (renderer && this.ocean) fishWaterLight(this.fish, this.ocean.floes, profile.night?.shimmer);
    this.fishClips = this.fish.map((f) => (f.animations.length ? new FishAnimation(f) : null));
    this.scene.add(this.bear, ...this.floes, ...this.fish);
    this.scenery = new Scenery(course, quality, assets, profile, parts,
      // Too wide for some old phones, which then keep the painted land.
      backdrop && (renderer?.capabilities.maxTextureSize ?? Infinity) >= backdrop.columns ? backdrop : null);
    this.scene.add(this.scenery.group);
    // Static iceberg bounds are computed once; floe proxies follow the exact interpolated render pose.
    this.cameraObstacles = new CameraObstacles(course, this.scenery.icebergs.map(berg => new Box3().setFromObject(berg)));
    this.floes.at(-1)!.add(this.scenery.flag);
    this.bearDetailIndex = this.floes.length + this.scenery.icebergs.length + this.fish.length;
    this.detail = new Detail(renderer, [
      ...this.floes.map((model) => ({ model, radius: 2.8, tolerance: 3 })),
      ...this.scenery.icebergs.map((model) => ({ model, radius: 10, tolerance: 3 })),
      ...this.fish.map((model) => ({ model, radius: 0.25, tolerance: 1.5, dives: true })),
      { model: this.bear, radius: 0.6, tolerance: 0.8 },
    ]);
    this.contact = new Contact(this.bear);
    if (nodes && parts) {
      this.nodeWater = surface(...quality.ocean, 1100);
      this.nodeOcean = new parts.NodeOcean(course, quality, this.nodeWater, profile, this.nodeCompute);
      this.nodeEnvironment = new parts.NodeEnvironment(this.scene, nodes.nodes, this.nodeWater, this.floes,
        this.bear, course.seed, quality, profile, undefined, this.nodeOcean, this.nodeCompute);
      if (profile.night) parts.moonlitFishNodes(this.fish, this.nodeOcean.floes, profile.night.shimmer);
    } else {
      this.snow = new Snow(this.floes, course.seed, this.contact, quality.name === 'high', profile);
    }
    this.springs = new Springs(this.bear);
    this.shake = new Shake(this.bear, BEAR);
    this.look = new BearLook(this.bear);
    this.body = new BearBody(this.bear);
    this.dodges = course.fish.map(() => new FishDodge());
    this.heights = course.fish.map(() => 1);
    this.paws = new PawLevel(this.bear);
    this.ground = snowLight(profile);
    // Do not construct shell or skin/lock shaders in geometry modes.
    if (diagnosticView && diagnosticSurface === 'wireframe' && !renderer)
      throw Error('Wireframe requires actual WebGL 2');
    this.hiddenDiagnosticLocks = diagnosticView && diagnosticSurface !== 'coat' ?
      inspectBareBear(this.bear, diagnosticSurface) : [];
    this.fur = diagnosticView && diagnosticSurface !== 'coat' ? null :
      Fur.grow(this.bear, quality.fur, debug && !diagnosticView ? layersAsked(location.search) : null, parts?.nodeHair);
    this.stats = !debug ? null : nodes ? new NodeStats(nodes.nodes, quality.name, () => this.fur?.drawn() ?? null, () => this.nodeOcean?.reflection ?? null, () => this.sharpness.share,
      () => ({ presentation: this.nodePresentation?.targetAccounting ?? null, reflection: this.nodeOcean?.targetAccounting ?? null })) : new Stats(container, renderer!, quality.name, this.fur?.describe());

    this.cues = new Cues(course, profile.night?.marks, parts, parts ? markShare(profile) : 1);
    this.scene.add(this.cues.group);
    this.effects = new Effects(course, quality.name, (floe, x, z) => this.levels.get(course.floes[floe]!.model)!.at(x, z), profile, parts?.createGameEffects(this.nodeCompute, quality.name, profile, this.nodeEnvironment!.tracks));
    this.scene.add(this.effects.group);

    const wire = new LineBasicMaterial({ color: 0xff2fd0, depthTest: false });
    course.floes.forEach((f, i) => {
      const { outline, top } = FLOE_SHAPES[f.model], points = new Float32Array(outline.flatMap((p) => [p.x, top + 0.01, p.z]));
      const line = new LineLoop(new BufferGeometry().setAttribute('position', new BufferAttribute(points, 3)), wire);
      line.name = String(i);
      this.collision.add(line);
    });
    const [width, height, length] = BEAR_CAPSULE.size;
    this.capsule = new Mesh(new CapsuleGeometry(width / 2, length - width, 4, 10).rotateX(Math.PI / 2).scale(1, height / width, 1),
      new MeshBasicMaterial({ color: 0xff2fd0, wireframe: true, depthTest: false, transparent: true }));
    this.collision.add(this.capsule);
    this.collision.visible = false;
    this.scene.add(this.collision);
    if (diagnosticEnvironment && (!diagnosticView || profile.name !== 'vpt-neutral-v1'))
      throw Error('Isolated scene requires authorized neutral diagnostic view');
    this.isolation = diagnosticEnvironment === 'isolated' ? new DiagnosticIsolation(this.scene, this.bear, this.poseDiagnostics?.overlay ?? null) : null;
    if (cameraSequence && !cameraBatch) throw Error('Camera sequence requires camera batch');
    if (cameraBatch && (!this.isolation || !diagnosticView || (diagnosticSurface !== 'geometry' && diagnosticSurface !== 'coat') || !debug || (diagnosticSurface === 'coat' && !this.fur)))
      throw Error('Invalid isolated camera batch scene');
  }

  get canvas() { return this.graphics.canvas; }

  toggleCollision() { this.collision.visible = !this.collision.visible; }

  resize(width: number, height: number, density: number) {
    const used = Math.min(density, this.quality.density);
    this.graphics.resize(width, height, used);
    this.sharpen();
    this.ocean?.resize(width, height, used);
  }

  /** Gives the pictures of the scene and its mirror image the size that the graphics card can keep up with. */
  private sharpen() {
    this.resizing = false;
    if (!this.nodePresentation) return;
    const { width, height } = this.nodePresentation.resize(this.sharpness.share);
    this.nodeOcean?.resize(width, height);
  }

  /** The bear has jumped: keep showing where it will land. */
  release(jump: JumpPrediction) {
    if (this.cameraEvidence) this.cameraLanding = jump.verdict === 'water' ? null : { ...jump.end };
    this.cues.release(jump);
    this.bearClips?.release(jump.floe < 0 ? Infinity : jump.flightTime);
  }

  private unreflected() { return [...(this.sky ? [this.sky] : []), this.cues.group, this.effects.group, ...this.scenery.unreflected, this.collision, ...(this.poseDiagnostics?.overlay ? [this.poseDiagnostics.overlay] : [])]; }

  /** Makes the shaders of both pictures. Call while the player still waits: made on demand, they stop the first picture for seconds. Only for WebGL. */
  async prepare(camera: PerspectiveCamera) {
    if (!(this.graphics instanceof LegacyGraphics) || !this.ocean) return;
    const canContinue = () => !this.disposed && this.graphics.diagnostics.phase === 'ready';
    if (!canContinue()) return;
    const renderer = this.graphics.legacy, { mirror, mesh } = this.ocean;
    if (mirror && !this.isolation) {
      this.fur?.use('mirror');
      startShaders(renderer, this.scene, camera, mirror, [mesh, ...this.unreflected()]);
    }
    this.fur?.use('main');
    const hidden = this.isolation?.hiddenRoots() ?? [];
    startShaders(renderer, this.scene, camera, null, hidden);
    // Prepare distinct textures while shaders compile, yielding between
    // bounded groups of calls so the loading UI can respond.
    this.preparationReport = await initializeTextures(renderer, texturesOf(drawnIn(this.scene, hidden)), {
      callsPerTurn: 8, canContinue,
    });
    if (!this.preparationReport.interrupted) await shadersReady(renderer, undefined, canContinue);
  }

  /** Forgets the previous run. */
  reset() { this.nodePresentation?.resetTemporal('replay'); this.nodeOcean?.reset(); this.batchPose = null; this.bounce = undefined; this.presentedBearLighting = null; this.presentedAnimation = null; this.cameraObstruction.reset(); this.cameraEvidence?.reset(); this.cameraLanding = null; this.cues.reset(); this.effects.reset(); this.springs.reset(); this.afloat = this.afloatCues = 0; this.raised = 0; this.shake.reset(); this.look.reset(); this.paws.reset(); this.water.reset(); this.weathering.reset(); this.held.fish = -1; for (const dodge of this.dodges) dodge.reset(); this.heights.fill(1); }

  /** Capture before old-device teardown, independently of native resources. */
  recoveryHistory(): SceneRecoveryHistory {
    return { coat: this.weathering.snapshot(), bearAnimation: this.bearClips?.snapshot() ?? null,
      afloat: this.afloat, afloatCues: this.afloatCues, sunk: this.sunk, raised: this.raised,
      stride: this.stride, lean: this.lean, bounce: this.bounce,
      cameraLanding: this.cameraLanding && { ...this.cameraLanding },
      obstruction: this.cameraObstruction.snapshot(), water: this.water.snapshot(), cues: this.cues.snapshot(), tracks: this.nodeEnvironment?.tracks?.snapshot() };
  }

  /** Apply before the replacement's validated first picture, never afterward. */
  restoreRecoveryHistory(history: SceneRecoveryHistory): void {
    if (!!this.bearClips !== !!history.bearAnimation) throw Error('recovery bear animation mismatch');
    if (history.bearAnimation) this.bearClips!.restore(history.bearAnimation);
    this.weathering.restore(history.coat);
    const { afloat, afloatCues, sunk, raised, stride, lean, bounce } = history;
    Object.assign(this, { afloat, afloatCues, sunk, raised, stride, lean, bounce });
    this.cameraLanding = history.cameraLanding && { ...history.cameraLanding };
    this.cameraObstruction.restore(history.obstruction);
    this.water.restore(history.water);
    this.cues.restore(history.cues);
    if (history.tracks) this.nodeEnvironment?.tracks?.restore(history.tracks);
  }

  /** What the last picture shows, for the sound. */
  get seen() { return { breaths: this.effects.breaths, effort: this.effects.effort, shake: this.shake.sprayPhase }; }

  /** Consume the authoritative tick even when no picture is drawn. */
  advanceWeather(state: GameState) { this.weathering.advance(state); this.nodeOcean?.advance(state); }

  /** Shows the caught fish in the bear's mouth for a moment. */
  hold(fish: number, now: number) {
    const { position, quaternion } = this.fish[fish]!;
    Object.assign(this.held, { fish, since: now, until: now + 900 });
    this.held.from.copy(position);
    this.held.turn.copy(quaternion);
    this.bearClips?.bite();
  }

  /**
   * `previous` is the bear one tick before `state`, `alpha` the position between the two.
   * Floes and fish are functions of time and need no interpolation.
   */
  render(state: GameState, previous: Bear, alpha: number, preview: JumpPrediction | null, camera: PerspectiveCamera, seconds: number, now: number, stride?: number): void | Promise<void> {
    const time = Math.max(0, state.tick - 1 + alpha) * DT, { bear } = state;
    const at = this.bearPosition(state, previous, alpha), yaw = previous.yaw + wrapAngle(bear.yaw - previous.yaw) * alpha;

    const poses = this.course.floes.map((floe) => floePose(floe, time));
    poses.forEach((pose, i) => {
      this.floes[i]!.position.set(pose.x, 0, pose.z);
      this.floes[i]!.rotation.y = pose.yaw;
      this.collision.children[i]!.position.copy(this.floes[i]!.position);
      this.collision.children[i]!.rotation.y = pose.yaw;
    });
    // Resolve once, before any camera-dependent LOD, reflections or main rendering.
    // Never feed the corrected pose back into the desired follow camera or simulation.
    let desiredCamera = camera;
    if (!this.diagnosticView) {
      this.cameraObstacles.update(poses);
      camera = this.cameraObstruction.resolve(camera, at, this.cameraObstacles.boxes, seconds);
    }
    this.followSnow(bear, at, yaw, poses, seconds);
    this.afloatCues = clamp(this.afloatCues + (bear.mode === 'swim' || bear.mode === 'climb' ? seconds : -seconds) / REST, 0, 1);
    const iceSpeed = groundSpeed(previous, bear);
    const own = bear.mode === 'ice' ? iceSpeed : Math.hypot(bear.position.x - previous.position.x, bear.position.z - previous.position.z) / DT;
    const phase = stride === undefined ? undefined : sampleGroundStride(stride, iceSpeed, alpha);
    this.poseBear(state, at, yaw, lerp(climbLead(previous), climbLead(bear), alpha), own, seconds, time, phase);
    // Pose the existing bear first so head/paw landmarks are from this exact frame.
    const diagnostic = this.diagnosticView ? diagnosticCamera(this.diagnosticView, this.bear, yaw, camera.aspect) : null;
    if (diagnostic) desiredCamera = camera = diagnostic.camera;
    this.poseFish(state, previous, time, at, yaw, seconds, now);
    const climbing = bear.mode === 'climb', under = climbing || bear.mode === 'ice' ? FLOE_SHAPES[this.course.floes[bear.floe]!.model] : null;
    const supportTop = under && under.top + this.raised, higher = this.higher(bear, time);
    this.contact.update(this.bear, supportTop, higher, climbing ? this.over(bear, time) : null);
    if (diagnostic && this.poseDiagnostics)
      diagnostic.evidence.pose = this.poseDiagnostics.sample(camera, this.bearClips!.snapshot().clips,
        this.contact.pawDiagnostics(supportTop, higher));
    let lighting: BearLightingFrame | null = null;
    if (this.fur) {
      // Evaluate the same interpolated moving floes already drawn this frame.
      // The fixed capsule centre offset is a presentation proxy, not an
      // authoritative position or a per-fragment ray trace.
      const night = this.profile.night;
      const origin = { x: this.bear.position.x, y: this.bear.position.y + BEAR_CAPSULE.center[1], z: this.bear.position.z };
      const coverage = night ? undefined : estimateBearSnowCoverage(origin, this.course.floes, poses);
      const prior = this.bounce, target = bearSnowBounceTarget(bear.mode, coverage);
      this.bounce = smoothBearSnowBounce(prior, target, seconds, !!night);
      this.fur.lit(this.bounce * (night?.bounce ?? 1), this.ground);
      if (this.cameraEvidence) lighting = { tick: state.tick, mode: bear.mode, profile: this.profile.name, time, seconds, origin,
        coverage: coverage ?? null, previous: prior ?? null, target, smoothed: this.bounce,
        nightMultiplier: night?.bounce ?? null, applied: this.fur.lightingInput() };
    }
    const drawn = { x: this.bear.position.x, y: at.y, z: this.bear.position.z };
    this.fur?.float((x, z) => swellAt(x, z, time), drawn.x, drawn.z, time);
    const weather = this.weathering.sample(alpha);
    this.fur?.weather(weather);
    // Existing debug-only observation lane. Sample the posed rig once and
    // publish only after the actual backend completes this picture.
    const animation = this.cameraEvidence && this.bearClips ? sampleAnimationFrame(this.bear,
      this.bearClips.snapshot(), state.tick, time, this.shake.sprayPhase, weather,
      (bear.mode === 'ice' || bear.mode === 'climb') && poses[bear.floe] ? { id: bear.floe, pose: poses[bear.floe]! } : null) : null;

    this.effects.update(time, poses, at, yaw, this.bearClips?.mouth(this.point) ?? mouthOf(at, yaw), bear, this.shake.sprayPhase);
    this.cues.update(preview, at, bear.mode === 'air', poses, seconds);

    // Sample the same resolved camera passed to either backend. The bear centre is a
    // presentation-space proxy, not a proof of pixel visibility or of HUD readability.
    if (bear.mode !== 'air') this.cameraLanding = null;
    const evidence = this.cameraEvidence ? measureCamera(state.tick, bear.mode, desiredCamera, camera,
      { x: this.bear.position.x, y: this.bear.position.y + BEAR_CAPSULE.center[1], z: this.bear.position.z },
      bear.mode === 'air' ? this.cameraLanding : preview && preview.verdict !== 'water' ? preview.end : null) : null;
    if (evidence && diagnostic) evidence.diagnostic = diagnostic.evidence;
    if (this.cameraBatch) {
      if (!this.cameraSequence && state.tick !== 0) throw Error('Camera batch cannot advance gameplay');
      const landing = bear.mode === 'air' ? this.cameraLanding : preview && preview.verdict !== 'water' ? preview.end : null;
      this.batchPose = { tick: state.tick, yaw, aspect: camera.aspect, landing: landing ? { ...landing } : null, supportTop, higher };
    }
    const observePresentation = () => {
      if (evidence?.diagnostic) evidence.diagnostic.presentation = observeDiagnosticSurface(this.bear,
        this.diagnosticSurface, this.profile, this.fur, this.hiddenDiagnosticLocks);
      if (evidence?.diagnostic && this.isolation) evidence.diagnostic.isolation = this.isolation.observe();
    };
    this.scenery.update(time, at, camera);
    if (this.nodeEnvironment) {
      if (this.resizing) this.sharpen();
      this.nodeEnvironment.update(time, drawn, camera, under && under.top + this.raised,
        this.higher(bear, time), climbing ? this.over(bear, time) : null, this.calm.matches);
      this.stats?.shadowTracking(this.nodeEnvironment.shadowTracking);
      const ocean = this.nodeOcean!, { nodes } = this.graphics as WebGPUGraphics;
      ocean.update(time, drawn, yaw, this.afloat, poses);
      ocean.look(camera);
      hideFish(this.fish, camera);
      const hidden = [this.nodeEnvironment.sky, ...this.unreflected(), ...this.fish.filter((f) => f.position.y < SUBMERGED)];
      const picture = (which: Picture) => {
        this.detail.use(which, camera, this.cameraBatch ? this.bearDetailIndex : bear.floe);
        this.fur?.use(which, this.cameraBatch ? undefined : camera);
      };
      picture('main');
      this.isolation?.apply();
      return this.nodePresentation!.render(this.scene, camera, this.stats ?? undefined, this.isolation ? undefined : {
        prepare: () => {
          picture('mirror');
          const ready = ocean.prepare(nodes, this.scene, camera, hidden);
          picture('main');
          return ready;
        },
        draw: () => {
          picture('mirror');
          ocean.reflect(nodes, this.scene, camera, hidden);
          picture('main');
        },
      }).then((shown) => {
        if (!shown || this.disposed) return;
        observePresentation();
        if (evidence) this.cameraEvidence?.record(evidence);
        if (lighting) this.presentedBearLighting = lighting;
        this.presentedAnimation = animation;
      });
    } else {
      const renderer = (this.graphics as LegacyGraphics).legacy;
      const ocean = this.ocean!, sky = this.sky!, tracking = this.sunTracking!;
      ocean.update(time, drawn, yaw, this.afloat, poses, swimWake(previous, bear));
      this.scenery.pack.look(camera);
      ocean.look(camera);
      sky.position.copy(camera.position);
      this.aurora(time, camera, renderer.domElement.height);
      // Align in the light's view plane, not coarse world X/Z steps.
      tracking.follow({ x: at.x, y: 0, z: at.z + 4 }, this.profile.sun.direction);
      if (this.stats) this.stats.shadowTracking(tracking.diagnostics());
      renderer.shadowMap.needsUpdate = true;
      this.stats?.begin();
      renderPasses(() => {
        if (this.isolation) return;
        this.detail.use('mirror', camera, bear.floe);
        this.fur?.use('mirror', camera);
        hideFish(this.fish, camera);
        ocean.reflect(renderer, this.scene, camera, [...this.unreflected(),
          ...this.fish.filter((f) => f.position.y < SUBMERGED)]);
        this.stats?.drew('mirror');
      }, () => {
        this.detail.use('main', camera, this.cameraBatch ? this.bearDetailIndex : bear.floe);
        this.fur?.use('main', this.cameraBatch ? undefined : camera);
        this.isolation?.apply();
        this.graphics.render(this.scene, camera);
        this.stats?.drew('main');
      });
    }
    this.stats?.end();
    observePresentation();
    if (evidence) this.cameraEvidence?.record(evidence);
    if (lighting) this.presentedBearLighting = lighting;
    this.presentedAnimation = animation;
  }

  /** Reuse the already presented checkpoint pose. No animation, IK, environment,
   * simulation or replay clock updates. All submitted work uses the original
   * actual renderer; the caller owns exclusive GPU admission and fencing. */
  redrawDiagnosticCamera(view: DiagnosticView, tick = 0): void | Promise<void> {
    const prior = this.cameraReport()?.latest, posed = this.batchPose;
    if (!this.cameraBatch || !this.isolation || !posed || !prior || (!this.cameraSequence && tick !== 0) || posed.tick !== tick ||
        prior.tick !== tick || this.presentedAnimation?.tick !== tick ||
        this.disposed || this.graphics.diagnostics.phase !== 'ready') throw Error('Missing frozen diagnostic checkpoint pose');
    const { camera, evidence: diagnostic } = diagnosticCamera(view, this.bear, posed.yaw, posed.aspect);
    const evidence = measureCamera(tick, prior.mode, camera, camera,
      { x: this.bear.position.x, y: this.bear.position.y + BEAR_CAPSULE.center[1], z: this.bear.position.z }, posed.landing);
    evidence.diagnostic = diagnostic;
    if (this.poseDiagnostics) {
      // Read the same posed rig and bound contact uniforms again, without
      // calling animation, IK, contact.update or the simulation. Only the
      // view-dependent projection and owned overlay buffer can be refreshed.
      const frozen = prior.diagnostic?.pose;
      if (!frozen) throw Error('Missing frozen diagnostic skeletal evidence');
      const observed = this.poseDiagnostics.sample(camera, this.bearClips!.snapshot().clips,
        this.contact.pawDiagnostics(posed.supportTop, posed.higher));
      if (JSON.stringify(poseMeasurements(frozen)) !== JSON.stringify(poseMeasurements(observed)))
        throw Error('Diagnostic redraw changed frozen skeletal measurements');
      diagnostic.pose = observed;
    }
    this.detail.use('main', camera, this.bearDetailIndex);
    // Identical quality-budgeted main-pass coat on every angle; no weather/lighting update.
    this.fur?.use('main');
    this.isolation.apply();
    const publish = () => {
      if (this.disposed || this.graphics.diagnostics.phase !== 'ready') throw Error('Diagnostic redraw lost its renderer');
      diagnostic.presentation = observeDiagnosticSurface(this.bear, this.diagnosticSurface, this.profile, this.fur, this.hiddenDiagnosticLocks);
      diagnostic.isolation = this.isolation!.observe();
      this.cameraEvidence!.record(evidence);
    };
    if (this.nodePresentation) {
      if (this.resizing) throw Error('Unexpected adaptive resolution change during camera batch');
      this.nodePresentation.resetTemporal('camera-cut');
      return this.nodePresentation.render(this.scene, camera, this.stats ?? undefined).then(shown => {
        if (!shown) throw Error('Diagnostic redraw was not presented');
        publish();
      });
    }
    const renderer = (this.graphics as LegacyGraphics).legacy;
    renderer.shadowMap.needsUpdate = true;
    this.stats?.begin();
    this.graphics.render(this.scene, camera);
    this.stats?.drew('main');
    this.stats?.end();
    publish();
  }

  /** Moves the northern lights by game time, so they stand still in a pause, and for players who asked for less motion. */
  private aurora(time: number, camera: PerspectiveCamera, screenHeight: number) {
    const { night } = this.profile;
    if (!night || !this.glow || !this.behind || !this.sky || !this.ocean) return;
    const t = this.calm.matches ? 0 : time, sky = this.sky.material.uniforms;
    sky.uAurora!.value = this.ocean.mesh.material.uniforms.uAurora!.value = t;
    sky.uScreen!.value = screenHeight;
    this.glow.intensity = night.glow.intensity * auroraGlow(t);
    // Steady, unlike the northern lights: the bear has to stay as easy to see when they fade.
    this.behind.intensity = night.behind;
    // From over the player's shoulder, low enough to reach the sides of things and hardly the snow.
    camera.getWorldDirection(this.behind.position).setY(0).normalize().multiplyScalar(-1).setY(0.35);
  }

  bearPosition(state: GameState, previous: Bear, alpha: number): Vec3 {
    const a = previous.position, b = state.bear.position;
    return { x: lerp(a.x, b.x, alpha), y: lerp(a.y, b.y, alpha), z: lerp(a.z, b.z, alpha) };
  }

  /** Draws the bear on the snow that one sees. The rules keep their flat top. */
  private followSnow(bear: Bear, at: Vec3, yaw: number, poses: readonly FloePose[], seconds: number) {
    let goal = 0;
    if (bear.mode === 'ice' || bear.mode === 'climb') {
      const pose = poses[bear.floe]!, { model } = this.course.floes[bear.floe]!, place = toLocal(pose, at.x, at.z);
      goal = weightOnIce(bear) * snowUnder(this.levels.get(model)!, place.x, place.z, yaw - pose.yaw, FLOE_SHAPES[model].top);
    }
    this.raised += (goal - this.raised) * (1 - Math.exp(-seconds / 0.07));
  }

  /** How much higher the snow lies at a place than under the bear as a whole. */
  private higher(bear: Bear, time: number): ((x: number, z: number) => number) | null {
    const floe = this.course.floes[bear.floe];
    // A climbing bear already leans on the snow with its front paws. Beside the floe the snow has no height, and nothing changes.
    if ((bear.mode !== 'ice' && bear.mode !== 'climb') || !floe) return null;
    const pose = floePose(floe, time), level = this.levels.get(floe.model)!, { top } = FLOE_SHAPES[floe.model];
    return (x, z) => { const at = toLocal(pose, x, z); return pawAbove(level, at.x, at.z, top) - this.raised; };
  }

  /** How far a place is over the floe that the bear climbs: 0 beside it, 1 from a paw's width inside. */
  private over(bear: Bear, time: number): (x: number, z: number) => number {
    const floe = this.course.floes[bear.floe]!, pose = floePose(floe, time), { outline } = FLOE_SHAPES[floe.model];
    return (x, z) => { const at = toLocal(pose, x, z); return clamp(edgeInfo(outline, at.x, at.z).inset / 0.08, 0, 1); };
  }

  private poseBear({ bear, caught }: GameState, at: Vec3, yaw: number, lead: number, own: number, seconds: number, time: number, stride?: number) {
    this.bear.position.set(at.x, at.y, at.z);
    this.bear.rotation.y = yaw;
    this.capsule.position.set(at.x, at.y + BEAR_CAPSULE.center[1], at.z);
    this.capsule.rotation.y = yaw;
    if (this.bearClips) {
      // Sample the current clip before using its reach state; do not stack a steep pitch on the authored launch.
      this.springs.release();
      this.shake.release();
      this.look.release();
      this.paws.release();
      this.bearClips.update(bear, own, seconds, time, stride);
      this.water.update(this.course, bear, at, yaw, time, seconds);
      const wet = this.water, forward = lead - wet.back;
      const influence = this.bearClips.flightPitchInfluence, middle = BEAR_CAPSULE.center[1];
      this.lean = smoothFlightPitch(this.lean, flightPitch(bear.velocity, influence) + wet.pitch, seconds, influence === 0);
      this.bear.rotation.set(this.lean, yaw, 0, 'YXZ');
      this.bear.position.y += middle * (1 - Math.cos(this.lean));
      this.bear.position.x -= middle * Math.sin(this.lean) * Math.sin(yaw) - forward * Math.sin(yaw);
      this.bear.position.z -= middle * Math.sin(this.lean) * Math.cos(yaw) - forward * Math.cos(yaw);
      this.afloat = clamp(this.afloat + (bear.mode === 'swim' ? seconds : -seconds) / FLOAT, 0, 1);
      this.bear.position.y += this.afloat * swellAt(at.x, at.z, time) + wet.height;
      // The snow gives a little under its paws.
      this.sunk = bear.mode === 'climb' ? weightOnIce(bear) : clamp(this.sunk + (bear.mode === 'ice' ? seconds : -seconds) / 0.12, 0, 1);
      this.bear.position.y += this.raised - SINK * this.sunk;
      // Recovery gestures remain gated by movement intent, not blocked travel.
      this.shake.apply(bear, bear.mode === 'ice' ? Math.hypot(bear.velocity.x, bear.velocity.z) : own, seconds);
      this.look.apply(this.prey(bear, caught, at, yaw, time), seconds);
      this.springs.apply(seconds);
      // While it climbs its paws carry it before its body has come down.
      const higher = this.higher(bear, time), deeper = bear.mode === 'climb' ? SINK * (1 - this.sunk) : 0;
      this.paws.apply(higher && ((x, z) => higher(x, z) - deeper), seconds);
      return;
    }
    this.stride += seconds * (bear.mode === 'swim' ? 5 : own * 6);
    const s = Math.sin(this.stride), swing = bear.mode === 'swim' ? 0.7 : Math.min(0.55, own * 0.4), charge = Math.max(0, bear.charge);
    let pitch = 0, drop = -0.1 * charge, legs = [s * swing, -s * swing, -s * swing, s * swing], head = 0.15 * charge;
    if (bear.mode === 'air') {
      pitch = flightPitch(bear.velocity, 1);
      legs = [-0.9, -0.9, 0.9, 0.9];
      head = bear.catchTime > 0 ? -0.6 * (bear.catchTime / CATCH.window) : 0;
    } else if (bear.mode === 'swim') {
      pitch = -0.12;
      drop = 0.02 * Math.sin(time * 3);
      head = -0.25;
    } else if (bear.mode === 'climb') pitch = -0.7 * Math.sin(Math.PI * (bear.climb.time / RECOVERY.climbTime));
    const { body, head: skull, FL, FR, HL, HR } = this.parts;
    if (body) { body.rotation.x = pitch; body.position.y = drop; }
    if (skull) skull.rotation.x = head;
    [FL, FR, HL, HR].forEach((leg, i) => { if (leg) { leg.rotation.x = legs[i]!; leg.scale.y = 1 + drop * (bear.mode === 'ice' ? 2.4 : 0); } });
  }

  /** The fish that a snapping bear is after: the nearest one in the air in front of it. */
  private prey(bear: Bear, caught: readonly boolean[], at: Vec3, yaw: number, time: number): Vec3 | null {
    if (bear.mode !== 'air' || bear.catchTime <= 0) return null;
    let best: Vec3 | null = null, least = 1.6;
    const mouth = mouthOf(at, yaw);
    for (const fish of this.course.fish) {
      if (caught[fish.id]) continue;
      const pose = fishPose(fish, time), far = Math.hypot(pose.x - mouth.x, pose.y - mouth.y, pose.z - mouth.z);
      if (pose.phase === 'leap' && far < least) { least = far; best = pose; }
    }
    return best;
  }

  private poseFish(state: GameState, previous: Bear, time: number, bearAt: Vec3, yaw: number, seconds: number, now: number) {
    const { bear } = state, falling = bear.mode === 'air', p = previous.position;
    const moving = falling ? bear.velocity : { x: (bear.position.x - p.x) / DT, y: (bear.position.y - p.y) / DT, z: (bear.position.z - p.z) / DT };
    this.bear.updateMatrixWorld(true);
    this.body.update();
    this.course.fish.forEach((fish, i) => {
      const model = this.fish[i]!, pose = fishPose(fish, time);
      if (state.caught[i]) {
        this.cues.hideFish(i);
        model.visible = this.held.fish === i && now < this.held.until;
        if (!model.visible) return;
        const mouth = this.bearClips?.mouth(this.point) ?? mouthOf(bearAt, yaw), since = (now - this.held.since) / 1000;
        const share = gulp(this.held.from, { x: mouth.x, y: mouth.y, z: mouth.z }, yaw, since, model.position);
        model.rotation.set(0, yaw + Math.PI / 2, 0);
        model.quaternion.slerp(this.held.turn, 1 - share);
        this.fishClips[i]?.update(false, wriggle(since), seconds, time + i);
        return;
      }
      model.visible = true;
      const height = this.heights[i] = leapHeight(this.heights[i]!, bear.floe > fish.gap, pose.y > 0, falling, seconds);
      model.position.set(pose.x, lowered(pose.y, height), pose.z).add(this.dodges[i]!.update(fish, time, this.body.limbs, moving, falling, seconds, height));
      // The factory's leap clip already contains the turn from rising to falling.
      const clips = this.fishClips[i];
      model.rotation.set(clips ? 0 : fishFallbackPitch(pose), fishVisualHeading(fish, pose), 0, 'YXZ');
      clips?.update(pose.phase === 'leap', pose.elapsed, seconds, time + i);
      // The authored skeleton owns the tail. Only diagnostic shapes need a procedural tail.
      if (!clips) {
        const tail = model.getObjectByName('tail');
        if (tail) tail.rotation.z = Math.sin(time * 14 + i) * 0.5;
      }

      this.cues.showFish(i, fish, time, pose.phase === 'cue' ? pose.cue : 0, bearAt, 1 - RESTING * this.afloatCues);
    });
  }

  private readonly point = new Vector3();

  /** Releases every GPU resource and the canvas. */
  dispose(cleanup = new SceneResourceCleanup()) {
    if (this.disposed) return;
    this.disposed = true;
    cleanup.run(() => this.stats?.dispose());
    cleanup.run(() => this.nodePresentation?.dispose());
    cleanup.run(() => this.detail.dispose(cleanup.release));
    cleanup.run(() => this.fur?.dispose());
    cleanup.run(() => this.nodeEnvironment?.dispose());
    if (this.nodeWater) cleanup.release(this.nodeWater);
    cleanup.run(() => cleanup.disposeGraph(this.scene));
    cleanup.run(() => this.cues.dispose());
    cleanup.run(() => this.effects.dispose());
    cleanup.run(() => this.snow?.dispose());
    cleanup.run(() => this.ocean?.dispose());
    cleanup.run(() => this.scenery.dispose());
    cleanup.run(() => this.light?.dispose());
    cleanup.run(() => this.sun?.shadow.dispose());
    cleanup.run(() => this.graphics.dispose());
    cleanup.throwIfFailed();
  }
}
