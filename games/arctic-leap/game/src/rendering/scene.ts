import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, DataTexture, DirectionalLight, Fog, Group, HemisphereLight,
  InstancedMesh, LineBasicMaterial, LineLoop, Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, RepeatWrapping,
  RingGeometry, Scene, SphereGeometry, Texture, Vector3, WebGLRenderer, type Camera,
} from 'three';
import type { AssetLibrary } from '../assets/loader';
import { CATCH, DT, FISH, RECOVERY } from '../simulation/constants';
import { fishPose, floePose, type Course } from '../simulation/course';
import { lerp, wrapAngle, type Vec3 } from '../simulation/math';
import { BEAR_CAPSULE, FLOE_SHAPES } from '../simulation/shapes';
import { mouthOf, type Bear, type GameState, type JumpPrediction } from '../simulation/simulation';

const SKY = 0xbfd9e6;
const VERDICT_COLOR = { safe: 0x3ddc84, uncertain: 0xffc53d, water: 0xff5a4f } as const;
const DOTS = 36, RINGS = 14;

/** Repeating wave normals; decoration only, gameplay water is flat at height zero. */
function waveNormals(size = 256): DataTexture {
  const data = new Uint8Array(size * size * 4), waves = [[1, 2, 1], [3, -1, 0.7], [-2, 5, 0.5], [7, 3, 0.35], [-5, 9, 0.3], [11, -8, 0.2]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0;
    waves.forEach(([a, b, h], i) => {
      const s = Math.cos(2 * Math.PI * ((a! * x + b! * y) / size) + i * 1.7) * h!;
      dx += s * Math.sign(a!) * 0.35;
      dy += s * Math.sign(b!) * 0.35;
    });
    const n = 1 / Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    data.set([(dx * n * 0.5 + 0.5) * 255, (dy * n * 0.5 + 0.5) * 255, (n * 0.5 + 0.5) * 255, 255], i);
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(60, 60);
  texture.magFilter = 1006;
  texture.minFilter = 1008;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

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
  private readonly sun = new DirectionalLight(0xfff1dc, 2.6);
  private readonly water: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly waves = waveNormals();
  private readonly seabed: Mesh;
  private readonly sky: Mesh;
  private readonly dots: InstancedMesh;
  private readonly dotPaint = new MeshBasicMaterial({ color: 0xffffff });
  private readonly target: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly rings: Ring[] = [];
  private readonly collision = new Group();
  private readonly capsule: Mesh;
  private readonly fishAirborne: boolean[];
  private stride = 0;
  private held = { fish: -1, until: 0 };

  constructor(container: HTMLElement, assets: AssetLibrary, private readonly course: Course) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.domElement.tabIndex = -1;
    this.renderer.domElement.setAttribute('aria-label', 'Game view');
    container.append(this.renderer.domElement);

    this.scene.background = new Color(SKY);
    this.scene.fog = new Fog(SKY, 45, 170);
    this.scene.add(new HemisphereLight(0xdcefff, 0x4a7080, 1.35), this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 });
    this.sun.shadow.normalBias = 0.03;

    const flat = (geometry: BufferGeometry) => geometry.rotateX(-Math.PI / 2);
    this.water = new Mesh(flat(new PlaneGeometry(400, 400)) as PlaneGeometry,
      new MeshStandardMaterial({ color: 0x1f6078, roughness: 0.28, metalness: 0.1, normalMap: this.waves, transparent: true, opacity: 0.78 }));
    this.water.receiveShadow = true;
    this.seabed = new Mesh(flat(new PlaneGeometry(400, 400)), new MeshBasicMaterial({ color: 0x0c3446 }));
    this.seabed.position.y = -5;
    this.sky = this.makeSky();
    this.scene.add(this.water, this.seabed, this.sky);

    this.floes = course.floes.map((f) => assets.create(f.model));
    this.fish = course.fish.map(() => assets.create('arctic-fish'));
    this.fishAirborne = course.fish.map(() => false);
    this.bear = assets.create('polar-bear-cub');
    this.bear.traverse((o) => { if (o.name) this.parts[o.name] = o; });
    this.scene.add(this.bear, ...this.floes, ...this.fish);
    this.placeScenery(assets);

    const ringPaint = (color: number) => new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false });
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
    this.target = new Mesh(flat(new RingGeometry(0.28, 0.4, 28)) as RingGeometry, new MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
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

  private makeSky(): Mesh {
    const geometry = new SphereGeometry(300, 24, 12), position = geometry.getAttribute('position');
    const low = new Color(SKY), high = new Color(0x5f9cc4), mixed = new Color(), colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) mixed.lerpColors(low, high, Math.min(1, Math.max(0, position.getY(i) / 170))).toArray(colors, i * 3);
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
  }

  /** Landmarks beyond the finish, and a flag on the last floe. */
  private placeScenery(assets: AssetLibrary) {
    const last = this.course.floes.at(-1)!;
    for (const [dx, dz, turn] of [[-24, 34, 0.4], [30, 52, 2.1], [-46, -18, 1.2]] as const) {
      const berg = assets.create('iceberg');
      berg.position.set(last.anchor.x + dx, -0.3, last.anchor.z + dz);
      berg.rotation.y = turn;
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
    this.renderer.setPixelRatio(Math.min(density, 2));
    this.renderer.setSize(width, height, false);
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
  render(state: GameState, previous: Bear, alpha: number, preview: JumpPrediction | null, camera: Camera, seconds: number, now: number): void {
    const time = Math.max(0, state.tick - 1 + alpha) * DT, { bear } = state;
    const at = this.bearPosition(state, previous, alpha), yaw = previous.yaw + wrapAngle(bear.yaw - previous.yaw) * alpha;

    this.course.floes.forEach((floe, i) => {
      const pose = floePose(floe, time);
      this.floes[i]!.position.set(pose.x, 0, pose.z);
      this.floes[i]!.rotation.y = pose.yaw;
      this.collision.children[i]!.position.copy(this.floes[i]!.position);
      this.collision.children[i]!.rotation.y = pose.yaw;
    });
    this.poseBear(bear, at, yaw, Math.hypot(bear.position.x - previous.position.x, bear.position.z - previous.position.z), seconds, time);
    this.poseFish(state, time, at, yaw, now);

    for (const ring of this.rings) {
      ring.age += seconds;
      const u = ring.age / ring.life;
      ring.mesh.visible = u < 1;
      ring.mesh.scale.setScalar(ring.size * (0.25 + 0.75 * u));
      ring.mesh.material.opacity = 0.8 * (1 - u);
    }
    this.showPreview(preview);

    this.water.position.set(at.x, 0, at.z);
    this.waves.offset.set((at.x * 60) / 400 + time * 0.02, (-at.z * 60) / 400 + time * 0.03);
    this.seabed.position.set(at.x, -5, at.z);
    this.sky.position.set(at.x, 0, at.z);
    this.sun.target.position.set(at.x, 0, at.z + 4);
    this.sun.position.set(at.x + 14, 20, at.z - 6);
    this.renderer.render(this.scene, camera);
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

  private poseFish(state: GameState, time: number, bearAt: Vec3, yaw: number, now: number) {
    this.course.fish.forEach((fish, i) => {
      const model = this.fish[i]!, cue = this.cues[i]!, pose = fishPose(fish, time);
      if (state.caught[i]) {
        cue.visible = false;
        model.visible = this.held.fish === i && now < this.held.until;
        const mouth = mouthOf(bearAt, yaw);
        model.position.set(mouth.x, mouth.y, mouth.z);
        model.rotation.set(0, yaw + Math.PI / 2, 0);
        return;
      }
      model.visible = true;
      model.position.set(pose.x, pose.y, pose.z);
      model.rotation.set(-pose.pitch, pose.yaw, 0, 'YXZ');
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
    this.scene.traverse((o) => {
      const { geometry, material } = o as Partial<Mesh>;
      geometry?.dispose();
      for (const m of material instanceof Material ? [material] : material ?? []) {
        for (const value of Object.values(m)) if (value instanceof Texture) value.dispose();
        m.dispose();
      }
    });
    this.dots.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
