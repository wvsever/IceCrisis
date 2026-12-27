import {
  ACESFilmicToneMapping, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CylinderGeometry, DirectionalLight, Fog, Group, InstancedMesh,
  LineBasicMaterial, LineLoop, Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, RingGeometry, Scene, SphereGeometry, Texture,
  Vector3, WebGLRenderer, type PerspectiveCamera,
} from 'three';
import type { AssetLibrary } from '../assets/loader';
import { CATCH, DT, FISH, RECOVERY } from '../simulation/constants';
import { fishPose, floePose, type Course } from '../simulation/course';
import { lerp, wrapAngle, type Vec3 } from '../simulation/math';
import { BEAR_CAPSULE, FLOE_SHAPES } from '../simulation/shapes';
import { mouthOf, type Bear, type GameState, type JumpPrediction } from '../simulation/simulation';
import { BearAnimation, FishAnimation } from './animation';
import { Detail, SUBMERGED } from './lod';
import { Ocean } from './ocean';
import type { Quality } from './quality';
import { createSky, HAZE, skyLight, SUN_COLOR, SUN_DIRECTION } from './sky';
import { Stats } from './stats';

const VERDICT_COLOR = { safe: 0x3ddc84, uncertain: 0xffc53d, water: 0xff5a4f } as const;
const DOTS = 36, RINGS = 14;

interface Ring { mesh: Mesh<RingGeometry, MeshBasicMaterial>; age: number; life: number; size: number }

/** Draws a game state. Reads the simulation, never changes it. */
export class SceneView {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly bear: Object3D;
  private readonly parts: Record<string, Object3D> = {};
  private readonly floes: Object3D[];
  private readonly fish: Object3D[];
  private readonly cues: Mesh<RingGeometry, MeshBasicMaterial>[];
  private readonly sun = new DirectionalLight(SUN_COLOR, 4.2);
  private readonly light: ReturnType<typeof skyLight>;
  private readonly ocean: Ocean;
  private readonly detail: Detail;
  private readonly bergs: Object3D[] = [];
  /** Present only with `?debug`. */
  readonly stats: Stats | null;
  private readonly sky: Mesh;
  private readonly dots: InstancedMesh;
  private readonly dotPaint = new MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  private readonly target: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly rings: Ring[] = [];
  private readonly collision = new Group();
  private readonly capsule: Mesh;
  private readonly fishAirborne: boolean[];
  /** Present for factory models; temporary shapes are posed directly. */
  private readonly bearClips: BearAnimation | null;
  private readonly fishClips: (FishAnimation | null)[];
  private stride = 0;
  private lean = 0;
  private held = { fish: -1, until: 0 };

  constructor(container: HTMLElement, assets: AssetLibrary, private readonly course: Course, private readonly quality: Quality, debug = false) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.domElement.tabIndex = -1;
    this.renderer.domElement.setAttribute('aria-label', 'Game view');
    container.append(this.renderer.domElement);

    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    // The shadows are drawn once per frame and shared with the reflection.
    this.renderer.shadowMap.autoUpdate = false;

    this.light = skyLight(this.renderer, quality.cloudDetail);
    this.scene.environment = this.light.texture;
    this.scene.fog = new Fog(HAZE, 40, 420);
    this.scene.add(this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.bias = -0.0006;

    const flat = (geometry: BufferGeometry) => geometry.rotateX(-Math.PI / 2);
    this.ocean = new Ocean(course, quality);
    this.sky = createSky(quality.cloudDetail);
    this.scene.add(this.ocean.mesh, this.sky);

    this.floes = course.floes.map((f) => assets.create(f.model));
    this.fish = course.fish.map(() => assets.create('arctic-fish'));
    this.fishAirborne = course.fish.map(() => false);
    this.bear = assets.create('polar-bear-cub');
    this.bear.traverse((o) => { if (o.name) this.parts[o.name] = o; });
    this.bearClips = this.bear.animations.length ? new BearAnimation(this.bear) : null;
    this.fishClips = this.fish.map((f) => (f.animations.length ? new FishAnimation(f) : null));
    this.scene.add(this.bear, ...this.floes, ...this.fish);
    this.placeScenery(assets);
    this.detail = new Detail(this.renderer, [
      ...this.floes.map((model) => ({ model, radius: 2.8, tolerance: 2 })),
      ...this.bergs.map((model) => ({ model, radius: 10, tolerance: 2 })),
      ...this.fish.map((model) => ({ model, radius: 0.25, tolerance: 1.5 })),
      { model: this.bear, radius: 0.6, tolerance: 0.8 },
    ]);
    this.stats = debug ? new Stats(container, this.renderer, quality.name) : null;

    const ringPaint = (color: number) => new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false });
    this.cues = course.fish.map(() => new Mesh(flat(new RingGeometry(0.8, 1, 28)) as RingGeometry, ringPaint(0xffffff)));
    // Transparent objects are sorted by distance; without this the water hides every ring beyond the bear.
    for (const cue of this.cues) cue.renderOrder = 1;
    this.scene.add(...this.cues);
    for (let i = 0; i < RINGS; i++) {
      const mesh = new Mesh(flat(new RingGeometry(0.75, 1, 28)) as RingGeometry, ringPaint(0xffffff));
      mesh.visible = false;
      mesh.renderOrder = 1;
      this.rings.push({ mesh, age: 1, life: 1, size: 1 });
      this.scene.add(mesh);
    }

    this.dots = new InstancedMesh(new SphereGeometry(0.045, 6, 5), this.dotPaint, DOTS);
    this.dots.frustumCulled = false;
    this.target = new Mesh(flat(new RingGeometry(0.28, 0.4, 28)) as RingGeometry, new MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, toneMapped: false }));
    this.target.renderOrder = 5;
    this.scene.add(this.dots, this.target);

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
  }

  get canvas() { return this.renderer.domElement; }

  /** Landmarks beyond the finish, and a flag on the last floe. */
  private placeScenery(assets: AssetLibrary) {
    const last = this.course.floes.at(-1)!;
    for (const [dx, dz, turn] of [[-24, 34, 0.4], [30, 52, 2.1], [-46, -18, 1.2]] as const) {
      const berg = assets.create('iceberg');
      berg.position.set(last.anchor.x + dx, -0.3, last.anchor.z + dz);
      berg.rotation.y = turn;
      this.bergs.push(berg);
      this.scene.add(berg);
    }
    const flag = new Group(), pole = new Mesh(new CylinderGeometry(0.035, 0.035, 2.6, 6), new MeshStandardMaterial({ color: 0x3b4a52 }));
    const cloth = new Mesh(new BoxGeometry(0.8, 0.5, 0.03), new MeshStandardMaterial({ color: 0xd8344a, roughness: 0.8 }));
    pole.position.y = FLOE_SHAPES[last.model].top + 1.3;
    cloth.position.set(0.42, FLOE_SHAPES[last.model].top + 2.3, 0);
    flag.add(pole, cloth);
    this.floes.at(-1)!.add(flag);
  }

  toggleCollision() { this.collision.visible = !this.collision.visible; }

  resize(width: number, height: number, density: number) {
    const used = Math.min(density, this.quality.density);
    this.renderer.setPixelRatio(used);
    this.renderer.setSize(width, height, false);
    this.ocean.resize(width, height, used);
  }

  ring(at: Vec3, size: number, life = 0.9) {
    const ring = this.rings.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    ring.mesh.position.set(at.x, 0.02, at.z);
    Object.assign(ring, { age: 0, life, size });
  }

  /** Shows the caught fish in the bear's mouth for a moment. */
  hold(fish: number, now: number) { this.held = { fish, until: now + 900 }; }

  /**
   * `previous` is the bear one tick before `state`, `alpha` the position between the two.
   * Floes and fish are functions of time and need no interpolation.
   */
  render(state: GameState, previous: Bear, alpha: number, preview: JumpPrediction | null, camera: PerspectiveCamera, seconds: number, now: number): void {
    const time = Math.max(0, state.tick - 1 + alpha) * DT, { bear } = state;
    const at = this.bearPosition(state, previous, alpha), yaw = previous.yaw + wrapAngle(bear.yaw - previous.yaw) * alpha;

    const poses = this.course.floes.map((floe) => floePose(floe, time));
    poses.forEach((pose, i) => {
      this.floes[i]!.position.set(pose.x, 0, pose.z);
      this.floes[i]!.rotation.y = pose.yaw;
      this.collision.children[i]!.position.copy(this.floes[i]!.position);
      this.collision.children[i]!.rotation.y = pose.yaw;
    });
    this.poseBear(bear, at, yaw, Math.hypot(bear.position.x - previous.position.x, bear.position.z - previous.position.z), seconds, time);
    this.poseFish(state, time, at, yaw, seconds, now);

    for (const ring of this.rings) {
      ring.age += seconds;
      const u = ring.age / ring.life;
      ring.mesh.visible = u < 1;
      ring.mesh.scale.setScalar(ring.size * (0.25 + 0.75 * u));
      ring.mesh.material.opacity = 0.8 * (1 - u);
    }
    this.showPreview(preview);

    this.ocean.update(time, at, bear.mode === 'swim', poses);
    this.sky.position.copy(camera.position);
    // The shadow area follows in steps, because a sliding shadow map flickers along edges.
    this.sun.target.position.set(Math.round(at.x / 2) * 2, 0, Math.round(at.z / 2) * 2 + 4);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIRECTION, 35);
    this.renderer.shadowMap.needsUpdate = true;
    this.stats?.begin();
    this.detail.use('mirror', camera, bear.floe);
    this.ocean.reflect(this.renderer, this.scene, camera, [this.sky, ...this.cues, ...this.rings.map((r) => r.mesh), this.dots, this.target, this.collision,
      ...this.fish.filter((f) => f.position.y < SUBMERGED)]);
    this.stats?.drew('mirror');
    this.detail.use('main', camera, bear.floe);
    this.renderer.render(this.scene, camera);
    this.stats?.drew('main');
    this.stats?.end();
  }

  bearPosition(state: GameState, previous: Bear, alpha: number): Vec3 {
    const a = previous.position, b = state.bear.position;
    return { x: lerp(a.x, b.x, alpha), y: lerp(a.y, b.y, alpha), z: lerp(a.z, b.z, alpha) };
  }

  private poseBear(bear: Bear, at: Vec3, yaw: number, moved: number, seconds: number, time: number) {
    this.bear.position.set(at.x, at.y, at.z);
    this.bear.rotation.y = yaw;
    this.capsule.position.set(at.x, at.y + BEAR_CAPSULE.center[1], at.z);
    this.capsule.rotation.y = yaw;
    const own = bear.mode === 'ice' ? Math.hypot(bear.velocity.x, bear.velocity.z) : moved / DT;
    if (this.bearClips) {
      // Follow the curve of the jump, turning about the middle of the body instead of the paws.
      const lean = bear.mode === 'air' ? -Math.atan2(bear.velocity.y, 5) * 0.5 : 0, middle = BEAR_CAPSULE.center[1];
      this.lean += (lean - this.lean) * Math.min(1, seconds * 10);
      this.bear.rotation.set(this.lean, yaw, 0, 'YXZ');
      this.bear.position.y += middle * (1 - Math.cos(this.lean));
      this.bear.position.x -= middle * Math.sin(this.lean) * Math.sin(yaw);
      this.bear.position.z -= middle * Math.sin(this.lean) * Math.cos(yaw);
      this.bearClips.update(bear, own, seconds, time);
      return;
    }
    this.stride += seconds * (bear.mode === 'swim' ? 5 : own * 6);
    const s = Math.sin(this.stride), swing = bear.mode === 'swim' ? 0.7 : Math.min(0.55, own * 0.4), charge = Math.max(0, bear.charge);
    let pitch = 0, drop = -0.1 * charge, legs = [s * swing, -s * swing, -s * swing, s * swing], head = 0.15 * charge;
    if (bear.mode === 'air') {
      pitch = -Math.atan2(bear.velocity.y, 5) * 0.6;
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

  private poseFish(state: GameState, time: number, bearAt: Vec3, yaw: number, seconds: number, now: number) {
    this.course.fish.forEach((fish, i) => {
      const model = this.fish[i]!, cue = this.cues[i]!, pose = fishPose(fish, time);
      if (state.caught[i]) {
        cue.visible = false;
        model.visible = this.held.fish === i && now < this.held.until;
        const mouth = this.bearClips?.mouth(this.point) ?? mouthOf(bearAt, yaw);
        model.position.set(mouth.x, mouth.y, mouth.z);
        model.rotation.set(0, yaw + Math.PI / 2, 0);
        return;
      }
      model.visible = true;
      model.position.set(pose.x, pose.y, pose.z);
      // The factory's leap clip already contains the turn from rising to falling.
      const clips = this.fishClips[i];
      model.rotation.set(clips ? 0 : -pose.pitch, pose.yaw, 0, 'YXZ');
      clips?.update(pose.phase === 'leap', pose.elapsed, seconds, time + i);
      const tail = model.getObjectByName('tail');
      if (tail) tail.rotation.z = Math.sin(time * 14 + i) * 0.5;

      const airborne = pose.phase === 'leap' && pose.y > 0;
      if (airborne !== this.fishAirborne[i]) { this.fishAirborne[i] = airborne; this.ring(pose, 0.9); }
      // Ripples tighten on the spot where the fish will break the surface.
      const start = fishPose(fish, time + (1 - pose.cue) * FISH.cueTime + 0.02);
      cue.visible = pose.phase === 'cue';
      cue.position.set(start.x, 0.025, start.z);
      cue.scale.setScalar(1.1 - 0.8 * pose.cue);
      cue.material.opacity = 0.35 + 0.6 * pose.cue;
    });
  }

  private readonly matrix = new Matrix4();
  private readonly point = new Vector3();
  private showPreview(preview: JumpPrediction | null) {
    this.dots.visible = this.target.visible = preview !== null;
    if (!preview) return;
    const { path, end, verdict } = preview;
    for (let i = 0; i < DOTS; i++) {
      const u = ((i + 1) / DOTS) * (path.length - 1), a = path[Math.floor(u)]!, b = path[Math.ceil(u)]!, f = u % 1;
      this.point.set(lerp(a.x, b.x, f), lerp(a.y, b.y, f), lerp(a.z, b.z, f));
      this.dots.setMatrixAt(i, this.matrix.makeTranslation(this.point));
    }
    this.dots.instanceMatrix.needsUpdate = true;
    this.dotPaint.color.set(VERDICT_COLOR[verdict]);
    this.target.material.color.set(VERDICT_COLOR[verdict]);
    this.target.position.set(end.x, Math.max(0.02, end.y + 0.02), end.z);
  }

  /** Releases every GPU resource and the canvas. */
  dispose() {
    this.stats?.dispose();
    this.detail.dispose();
    this.scene.traverse((o) => {
      const { geometry, material } = o as Partial<Mesh>;
      geometry?.dispose();
      for (const m of material instanceof Material ? [material] : material ?? []) {
        for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
        m.dispose();
      }
    });
    this.dots.dispose();
    this.ocean.dispose();
    this.light.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
