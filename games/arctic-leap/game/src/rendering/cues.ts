import {
  BackSide, Color, GreaterDepth, Group, InstancedMesh, LessEqualDepth, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, SphereGeometry,
} from 'three';
import { toLocal, type Course, type Fish, type FloePose } from '../simulation/course';
import { clamp, type Vec3 } from '../simulation/math';
import { edgeInfo, FLOE_SHAPES } from '../simulation/shapes';
import type { JumpPrediction } from '../simulation/simulation';
import { fishRipple } from './fish-ripple';
import type { NodeScene } from './node-scene';
import { MARK_LIGHT } from './cue-light';
import { groundLight, type Ground } from './picture-mix';
import { BEAR_CLEARANCE, landingMarkSize, TRAJECTORY_DOTS, visitTrajectoryDots } from './cue-layout';

const VERDICT_COLOR = { safe: 0x3ddc84, uncertain: 0xffc53d, water: 0xff5a4f } as const;
/** A shape for every verdict, so that nobody has to tell them apart by colour. */
const SHAPE = { ring: 0, safe: 1, uncertain: 2, water: 3, shade: 4 } as const;
const VERDICT_SHAPE = { safe: SHAPE.safe, uncertain: SHAPE.uncertain, water: SHAPE.water } as const;
/** Seconds the marker stays after touchdown. */
const LINGER = 0.15;
/** How strongly the landing stays marked once the bear has jumped: nothing is left to choose. */
const FLYING = 0.7;
/** Metres over which the mark of a fall into the water fades at the end, or it would lie across the bear and its splash. */
const ABOVE = 0.9;
/** Ripples further away than this are not shown through the bear. */
const NEAR = 14;

const vertexShader = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xz;
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  // Compare depth as if the mark were a little nearer, so that bumps in the snow do not cut into it.
  vec4 nearer = projectionMatrix * vec4(view.xyz * (1.0 - 0.35 / length(view.xyz)), 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;

const fragmentShader = /* glsl */ `
uniform int uShape;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uOutline;
/** Metres from the middle of the mark to its edge: lines have a width in metres, however large the mark is. */
uniform float uSize;
varying vec2 vAt;
/** Half the width of a line: its size on the ground, but never thinner than this many pixels. */
float line(float distance, float width, float pixels, float pixel) {
  float w = max(width, pixels * pixel);
  return 1.0 - smoothstep(w - 0.5 * pixel, w + 0.5 * pixel, distance);
}
void main() {
  float r = length(vAt), pixel = fwidth(r), fill = 0.0, dark = 0.0;
  if (uShape == ${SHAPE.shade}) {
    fill = 1.0 - smoothstep(0.15, 1.0, r);
  } else if (uShape == ${SHAPE.water}) {
    float d = min(abs(vAt.x - vAt.y), abs(vAt.x + vAt.y)) * 0.7071, p = fwidth(d), w = 0.030 / uSize, rim = uOutline / uSize;
    float inside = 1.0 - smoothstep(0.74, 0.76, r), around = 1.0 - smoothstep(0.80, 0.82, r);
    fill = line(d, w, 1.3, p) * inside;
    dark = line(d, w + rim, 2.2, p) * around;
  } else {
    float d = abs(r - 0.7), w = (uShape == ${SHAPE.ring} ? 0.024 : 0.026) / uSize, rim = uOutline / uSize;
    fill = line(d, w, 1.2, pixel);
    dark = line(d, w + rim, 2.2, pixel);
    // Within the ring of a fish lie the finer ripples of the water that it stirs.
    if (uShape == ${SHAPE.ring}) fill = max(fill, 0.45 * max(line(abs(r - 0.44), 0.5 * w, 0.7, pixel), 0.7 * line(abs(r - 0.21), 0.5 * w, 0.7, pixel)));
    if (uShape == ${SHAPE.uncertain}) {
      float gaps = cos(atan(vAt.y, vAt.x) * 6.0);
      fill *= smoothstep(-0.15, 0.05, gaps);
      dark *= smoothstep(-0.5, -0.3, gaps);
    }
    if (uShape == ${SHAPE.safe}) {
      fill = max(fill, 1.0 - smoothstep(0.10, 0.12, r));
      dark = max(dark, 1.0 - smoothstep(0.10 + rim, 0.12 + rim, r));
    }
  }
  dark *= step(0.001, uOutline);
  float cover = max(fill, dark * 0.85);
  if (cover * uOpacity < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(0.004, 0.018, 0.035), uColor, dark > 0.0 ? fill : 1.0), cover * uOpacity);
  #include <colorspace_fragment>
}`;

/** A flat mark on the ice or water. Where something stands in front of it, it shows through faintly. */
class Mark {
  readonly group = new Group();
  private readonly uniforms;
  private ground: Ground = 'water';

  constructor(plane: PlaneGeometry, color: number | Color, outline: number, through: number, nodes?: NodeScene, share = 1) {
    this.uniforms = { uShape: { value: SHAPE.ring as number }, uColor: { value: new Color(color) }, uOpacity: { value: 1 }, uOutline: { value: outline }, uSize: { value: 1 } };
    if (nodes) {
      const add = (hidden: boolean) => {
        const owner = nodes.createNodeMark(hidden, share);
        const mesh = new Mesh(plane, owner.material);
        mesh.renderOrder = 5;
        if (hidden) mesh.name = 'through';
        mesh.onBeforeRender = () => owner.update(this.uniforms.uShape.value, this.uniforms.uColor.value,
          this.uniforms.uOpacity.value * (hidden ? through : 1), this.uniforms.uOutline.value, this.uniforms.uSize.value,
          // What hides a mark is nearly always the bear or a floe.
          groundLight(hidden ? 'snow' : this.ground, share));
        this.group.add(mesh);
      };
      add(false);
      if (through > 0) add(true);
      return;
    }
    const paint = (hidden: boolean) => new ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false, depthFunc: hidden ? GreaterDepth : LessEqualDepth,
      uniforms: hidden ? { ...this.uniforms, uOpacity: { value: 0 } } : this.uniforms,
    });
    const front = new Mesh(plane, paint(false));
    // Transparent objects are sorted by distance; without this the water hides marks beyond the bear.
    front.renderOrder = 5;
    this.group.add(front);
    if (through > 0) {
      const back = new Mesh(plane, paint(true));
      back.renderOrder = 5;
      back.name = 'through';
      back.onBeforeRender = () => { back.material.uniforms.uOpacity!.value = this.uniforms.uOpacity.value * through; };
      this.group.add(back);
    }
  }

  show(at: Vec3, size: number, opacity: number, shape: number = SHAPE.ring, ground: Ground = 'water', color?: number | Color, strength = 1) {
    this.group.visible = opacity > 0.004;
    this.group.position.set(at.x, at.y, at.z);
    this.group.scale.setScalar(size);
    this.uniforms.uOpacity.value = opacity;
    this.uniforms.uSize.value = size;
    this.uniforms.uShape.value = shape;
    this.ground = ground;
    if (color !== undefined) this.uniforms.uColor.value.set(color).multiplyScalar(strength);
  }

  hide() { this.group.visible = false; }
  /** Whether the hidden part may show through. */
  set through(on: boolean) { const back = this.group.getObjectByName('through'); if (back) back.visible = on; }
}

/** Everything drawn to help the player aim and time a jump. It is not part of the world: no shadow, no reflection. */
export class Cues {
  readonly group = new Group();
  private readonly fish: Mark[];
  private readonly landing: Mark;
  private readonly shade: Mark;
  private readonly dots: InstancedMesh;
  private readonly rims: InstancedMesh;
  private readonly paint = new MeshBasicMaterial({ toneMapped: false, fog: false });
  private readonly matrix = new Matrix4();
  private released: JumpPrediction | null = null;
  private left = 0;
  private readonly verdicts: Record<JumpPrediction['verdict'], number | Color>;

  /** Strength makes the preview brighter at night; node selection is independent. `share` is that of `markShare`, for the nodes only. */
  constructor(private readonly course: Course, private readonly strength = 1, nodes?: NodeScene, private readonly share = 1) {
    const plane = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.verdicts = nodes ? MARK_LIGHT : VERDICT_COLOR;
    this.fish = course.fish.map(() => new Mark(plane, nodes ? MARK_LIGHT.ring : 0xffffff, 0, 0.3, nodes, share));
    this.landing = new Mark(plane, 0xffffff, 0.016, 0.2, nodes, share);
    this.shade = new Mark(plane, nodes ? MARK_LIGHT.shade : 0x0f3560, 0, 0, nodes, share);
    this.dots = new InstancedMesh(new SphereGeometry(0.027, 10, 8), this.paint, TRAJECTORY_DOTS);
    this.rims = new InstancedMesh(new SphereGeometry(0.036, 10, 8), new MeshBasicMaterial({ color: new Color(0x0a2230).multiplyScalar(share), side: BackSide, toneMapped: false, fog: false }), TRAJECTORY_DOTS);
    this.rims.instanceMatrix = this.dots.instanceMatrix;
    this.dots.frustumCulled = this.rims.frustumCulled = false;
    this.group.add(...this.fish.map((m) => m.group), this.shade.group, this.landing.group, this.rims, this.dots);
    this.reset();
  }

  snapshot() { return { released: structuredClone(this.released), left: this.left }; }

  restore(snapshot: ReturnType<Cues['snapshot']>) {
    this.released = structuredClone(snapshot.released);
    this.left = snapshot.left;
  }

  reset() {
    this.released = null;
    this.left = 0;
    for (const mark of [...this.fish, this.landing, this.shade]) mark.hide();
    this.dots.visible = this.rims.visible = false;
  }

  /** The jump has begun: the place where it will come down stays marked. */
  release(jump: JumpPrediction) { this.released = jump; this.left = LINGER; }

  update(preview: JumpPrediction | null, bear: Vec3, flying: boolean, poses: readonly FloePose[], seconds: number) {
    if (preview) this.released = null;
    if (this.released && !flying) { this.left -= seconds; if (this.left <= 0) this.released = null; }
    this.showPath(preview);

    const jump = preview ?? this.released;
    if (jump) {
      const { path, end, verdict } = jump, start = path[0]!, reach = Math.hypot(end.x - start.x, end.z - start.z);
      const opacity = (preview ? clamp((reach - BEAR_CLEARANCE) / 0.5, 0, 1) : FLYING * clamp(this.left / LINGER, 0, 1) * (end.y < 0.1 ? flying ? clamp((bear.y - end.y) / ABOVE, 0, 1) : 0 : 1));
      this.landing.show({ x: end.x, y: Math.max(0.02, end.y + 0.02), z: end.z }, landingMarkSize(jump), opacity, VERDICT_SHAPE[verdict], verdict === 'water' ? 'water' : 'snow', this.verdicts[verdict], this.strength);
    } else this.landing.hide();

    if (flying) this.showShade(bear, poses);
    else this.shade.hide();
  }

  /** `strength` is less than 1 while no fish can be caught. Anticipate emergence; expand a separate, surface-anchored ring on re-entry. */
  showFish(i: number, fish: Fish, time: number, cue: number, bear: Vec3, strength = 1) {
    const ripple = fishRipple(fish, time, cue);
    if (!ripple) return this.fish[i]!.hide();
    const { at, radius, opacity, anticipation } = ripple;
    // The line sits at 0.7 of the mark's size.
    this.fish[i]!.show(at, radius / 0.7, opacity * strength);
    this.fish[i]!.through = anticipation && Math.hypot(at.x - bear.x, at.z - bear.z) < NEAR;
  }

  hideFish(i: number) { this.fish[i]!.hide(); }

  /** A soft shade straight below the bear in flight: the sun throws its real shadow far to one side. */
  private showShade(bear: Vec3, poses: readonly FloePose[]) {
    let ground = 0;
    this.course.floes.forEach((floe, i) => {
      const pose = poses[i]!, { outline, top } = FLOE_SHAPES[floe.model];
      if (Math.hypot(bear.x - pose.x, bear.z - pose.z) > 4) return;
      const local = toLocal(pose, bear.x, bear.z);
      if (edgeInfo(outline, local.x, local.z).inset > -0.1) ground = top;
    });
    const height = Math.max(0, bear.y - ground);
    this.shade.show({ x: bear.x, y: ground + 0.02, z: bear.z }, 0.42 + 0.12 * height, 0.42 * clamp(height / 0.15, 0, 1) / (1 + 0.5 * height), SHAPE.shade, ground > 0 ? 'snow' : 'water');
  }

  private showPath(preview: JumpPrediction | null) {
    let count = 0;
    if (preview) {
      visitTrajectoryDots(preview.path, (x, y, z) => {
        this.dots.setMatrixAt(count++, this.matrix.makeTranslation(x, y, z));
      });
      this.dots.instanceMatrix.needsUpdate = true;
      this.paint.color.set(this.verdicts[preview.verdict]).multiplyScalar(this.strength * this.share);
    }
    this.dots.count = this.rims.count = count;
    this.dots.visible = this.rims.visible = count > 0;
  }

  /** Geometry and materials are released with the scene. */
  dispose() { this.dots.dispose(); this.rims.dispose(); }
}
