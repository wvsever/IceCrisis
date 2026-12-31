/** What is in the air above any course: gulls, and fine snow around the camera. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { MeshStandardNodeMaterial, NodeMaterial, type Node } from 'three/webgpu';
import { abs, attribute, cameraPosition, cameraViewMatrix, cos, cross, float, Fn, fract, length, max, min, mix, mod, normalGeometry, normalize, positionGeometry, positionLocal, referenceAttribute, select, sign, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ball, bent, limb } from './animals.ts';
import type { Course } from '../sim/track.ts';
import { hazed, shownOf } from '../../../../arctic-engine/picture/film.ts';
import { WIND } from './jets.ts';
import { SLOPES } from './slopes.ts';
import { oceanOf } from './ocean.ts';
import { cloud, inPoint, litDrop, SHADE, whole } from '../../../../arctic-engine/effects/particles.ts';
import { shared } from '../../../../arctic-engine/tsl/uniforms.ts';

/** `on`: to measure what snow, sea smoke and drifts cost. */
export const AIR = { on: true };
/** The circle in which a gull flies. */
export interface Flight { x: number; z: number; r: number; y: number; speed: number; phase: number }

/** Where the wing turns: the shoulder and the wrist, in metres from the middle and along the wing. */
const SHOULDER = 0.035, WRIST = 0.32;
/** A herring gull with a span of 1.4 metres and its wings straight out, nose towards +z. `wing` is how far out a place lies on its wing, left or right, and 0 on the body. */
export function gull() {
  const white = new Color(0xe9ecec), grey = new Color(0x74808a), black = new Color(0x15171a), bill = new Color(0xd9a521), dim = new Color(0xc3cad0), parts: BufferGeometry[] = [];
  // From the bill to the tail. The back is on the side where the sine is below zero.
  const body = limb([[0, 0.012, 0.31, 0.003, 0.004], [0, 0.021, 0.29, 0.007, 0.01], [0, 0.026, 0.262, 0.012, 0.015], [0, 0.031, 0.238, 0.03, 0.031], [0, 0.031, 0.2, 0.039, 0.041], [0, 0.017, 0.14, 0.046, 0.05], [0, 0, 0.05, 0.066, 0.068], [0, -0.004, -0.06, 0.064, 0.06], [0, 0.003, -0.17, 0.038, 0.032], [0, 0.007, -0.25, 0.045, 0.011], [0, 0.006, -0.34, 0.072, 0.005]], [1, 0, 0], 10, 1, (u, a) => u < 0.21 ? bill : u > 0.55 && u < 0.78 && Math.sin(a) < -0.45 ? grey : Math.sin(a) > 0.3 ? dim : white);
  body.setAttribute('wing', new BufferAttribute(new Float32Array(body.attributes.position!.count), 1)); parts.push(body);
  for (const k of [-1, 1]) { const eye = ball(new Vector3(k * 0.034, 0.043, 0.224), 0.0065, 0x0b0b0b); eye.setAttribute('wing', new BufferAttribute(new Float32Array(eye.attributes.position!.count), 1)); parts.push(eye); }
  // [out, front edge, width, thickness]: broad to the wrist, then swept back to a point.
  const PLAN = [[-0.02, 0.1, 0.21, 0.03], [0.1, 0.112, 0.205, 0.027], [0.21, 0.138, 0.19, 0.023], [0.32, 0.16, 0.18, 0.018], [0.43, 0.125, 0.15, 0.012], [0.54, 0.06, 0.11, 0.008], [0.62, -0.01, 0.068, 0.005], [0.665, -0.065, 0.02, 0.003]] as const;
  // Around a section, upper side first: how far back, how high, and whether it is the upper side. The hollow below gives the lift.
  const RING = [[0, 0, 1], [0.12, 0.62, 1], [0.4, 0.66, 1], [0.8, 0.3, 1], [0.86, 0.24, 1], [1, 0, 1], [1, 0, 0], [0.75, 0.1, 0], [0.3, -0.1, 0], [0.08, -0.32, 0], [0, 0, 0]] as const, LONG = 20;
  for (const k of [-1, 1]) {
    const at: number[] = [], paint: number[] = [], out: number[] = [], index: number[] = [];
    for (let i = 0; i <= LONG; i++) {
      // The long feathers of the hand end one behind the other.
      const [d, front, wide, thick] = bent(PLAN, i / LONG) as [number, number, number, number], notch = d > WRIST ? (i % 2) * 0.012 * Math.min(1, (d - WRIST) * 8) : 0;
      RING.forEach(([back, high, top], j) => {
        at.push(k * (SHOULDER + d), high * thick + 0.022, front - back * (wide - notch)); out.push(k * Math.max(d, 0.0001));
        const tip = d > 0.53 + (back - 0.4) * 0.05, c = tip ? (d > 0.655 ? white : black) : top ? (back > 0.83 || back === 0 ? white : grey) : d > 0.45 && back > 0.7 ? dim.clone().lerp(grey, 0.5) : dim; paint.push(c.r, c.g, c.b);
        if (i < LONG && j < RING.length - 1) { const a = i * RING.length + j, b = a + RING.length; index.push(...(k > 0 ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, a + 1, b + 1, b])); }
      });
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(out.length * 2), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(paint), 3)); g.setAttribute('wing', new BufferAttribute(new Float32Array(out), 1)); g.setIndex(index); g.computeVertexNormals(); parts.push(g);
  }
  return mergeGeometries(parts)!;
}

export class Air {
  readonly root = new Group();
  private readonly time = shared(0);
  private readonly eye = shared(new Vector3());
  private readonly tall = shared(800);
  private readonly birds: InstancedMesh;
  private readonly flights: readonly Flight[];

  /** `height`: of the land; well below zero over open water. Without a course there is no sea smoke and no drifting snow. */
  constructor(flights: readonly Flight[], course?: Course, height?: (x: number, z: number) => number) {
    this.flights = flights; let seed = 23; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const skin = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.75 }), birds = gull(), stand = referenceAttribute('instanceMatrix', 'mat4') as unknown as Node<'mat4'>;
    // A few strokes, then a glide on stiff wings. The hand follows the arm late, and it folds a little on the way up.
    const phase = attribute<'float'>('phase', 'float'), wing = attribute<'float'>('wing', 'float'), out = abs(wing), way = sign(wing), on = smoothstep(0, 0.02, out), beat = smoothstep(0.1, 0.6, sin(this.time.mul(0.8).add(phase.mul(3)))), turn = this.time.mul(15).add(phase.mul(7)), stroke = sin(turn).mul(beat);
    const arm = stroke.mul(0.55).add(0.2).mul(on).toVar(), hand = arm.add(sin(turn.sub(1.2)).mul(beat).mul(0.5)).sub(beat.mul(0.12)).sub(0.3).toVar(), inner = min(out, WRIST), outer = max(out.sub(WRIST), 0), high = positionGeometry.y.sub(0.022), bend = mix(arm, hand, smoothstep(WRIST - 0.06, WRIST + 0.06, out)).mul(on).toVar(), c = cos(bend), s = sin(bend);
    // The wing keeps its length while it turns, and its light turns with it. The body moves against the stroke.
    const flown = vec3(way.mul(cos(arm).mul(inner).add(cos(hand).mul(outer)).add(SHOULDER).sub(s.mul(high))), sin(arm).mul(inner).add(sin(hand).mul(outer)).add(c.mul(high)).add(0.022), positionGeometry.z.sub(outer.mul(beat).mul(max(cos(turn), 0)).mul(0.25)));
    const posed = mix(positionGeometry, flown, on).add(vec3(0, stroke.mul(-0.03), 0)), n = normalGeometry, lit = mix(n, vec3(n.x.mul(c).sub(way.mul(s).mul(n.y)), way.mul(s).mul(n.x).add(c.mul(n.y)), n.z), on);
    // Three.js has put the bird in its place by now, so only the difference is added.
    skin.positionNode = positionLocal.add(stand.mul(vec4(posed.sub(positionGeometry), 0)).xyz); skin.normalNode = normalize(varying(cameraViewMatrix.mul(vec4(stand.mul(vec4(lit, 0)).xyz, 0)).xyz));
    birds.setAttribute('phase', new InstancedBufferAttribute(new Float32Array(this.flights.map((f) => f.phase)), 1));
    this.birds = new InstancedMesh(birds, skin, this.flights.length); this.birds.frustumCulled = false; this.birds.userData.mirrored = false; this.root.add(this.birds);

    if (!AIR.on) return;
    // Fine snow in the air: a box of it goes with the camera, and what leaves on one side comes back on the other.
    const COUNT = 1700, at = new Float32Array(COUNT * 3); for (let n = 0; n < at.length; n++) at[n] = random();
    const box = vec3(44, 16, 44), place = attribute<'vec3'>('place', 'vec3'), blown = place.mul(box).add(vec3(this.time.mul(WIND[0]).add(sin(this.time.mul(0.7).add(place.y.mul(20))).mul(0.6)), this.time.mul(-0.8), this.time.mul(WIND[1])));
    const p = mod(blown.sub(this.eye).add(box.mul(0.5)), box).sub(box.mul(0.5)), d = length(p), view = cameraViewMatrix.mul(vec4(p.add(this.eye), 1)), r = length(inPoint.sub(0.5)), light = litDrop(p.div(max(d, 0.01)) as Node<'vec3'>).toVar();
    // One in four is a crystal that turns: a glint towards the sun now and then, and hardly seen between.
    const crystal = select(fract(place.x.mul(61)).lessThan(0.25), 1, 0), flash = max(sin(this.time.mul(place.z.mul(5).add(3)).add(place.y.mul(90))), 0).pow(40).mul(crystal).mul(smoothstep(0.7, 2, light.x)).toVar();
    this.root.add(cloud({ place: new InstancedBufferAttribute(at, 3) }, 4, {
      view, size: this.tall.mul(mix(0.045, 0.03, crystal)).div(max(float(0.5), view.z.negate())).clamp(1, 7), colour: shownOf(vec3(...SHADE).add(light).mul(flash.mul(2).add(1)) as Node<'vec3'>).toVarying(), alpha: whole(smoothstep(1.5, 4, d).mul(mix(0.5, flash.mul(0.8).add(0.12), crystal)).mul(float(1).sub(smoothstep(14, 22, d)))).mul(float(1).sub(r.mul(2))),
    }));
    if (course && height) this.root.add(this.wisps(course, height, random));
  }

  /** Sea smoke that creeps over the open water far away, and snow that gusts blow low over the banks. */
  private wisps({ bank, LENGTH, pointAt, sea: waves, open }: Course, height: (x: number, z: number) => number, random: () => number) {
    const SEA = 130, SNOW = 170, PATH = 11, from: number[] = [], kind: number[] = [], way = Math.hypot(...WIND), wx = WIND[0] / way, wz = WIND[1] / way;
    for (let n = 0, sea = 0, snow = 0; n < 5000 && sea + snow < SEA + SNOW; n++) {
      const wet = sea < SEA && (snow >= SNOW || n % 2 === 0), s = random() * LENGTH, side = random() < 0.5 ? 1 : -1, edge = bank(s, side).edge, p = pointAt(s, side * (wet ? edge * random() * 1.3 : edge + 3 + random() * 24)), chance = random(), size = 0.6 + random() * 0.7;
      const a = height(p.x - wx * PATH / 2, p.z - wz * PATH / 2), m = height(p.x, p.z), b = height(p.x + wx * PATH / 2, p.z + wz * PATH / 2);
      // Smoke needs water all along its way, and drifting snow a bank without a steep step.
      if (wet ? Math.max(a, m, b) > -1 : Math.min(a, m, b) < 0.4 || Math.abs(a - m) + Math.abs(m - b) > 1.6) continue;
      if (wet) sea++; else snow++;
      from.push(p.x, wet ? 0 : a, p.z); kind.push(wet ? 1 : 0, chance, size, wet ? (open?.(p.x, p.z) ?? 1) : b);
    }
    const g = new InstancedBufferGeometry(); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setAttribute('begin', new InstancedBufferAttribute(new Float32Array(from), 3)); g.setAttribute('wisp', new InstancedBufferAttribute(new Float32Array(kind), 4)); g.instanceCount = from.length / 3;
    const m = new NodeMaterial(); m.name = 'Sea smoke and drifting snow'; m.transparent = true; m.depthWrite = m.fog = false; m.side = DoubleSide;
    const start = attribute<'vec3'>('begin', 'vec3'), k = attribute<'vec4'>('wisp', 'vec4'), sea = k.x.greaterThan(0.5), q = positionGeometry, turn = this.time.mul(select(sea, 0.11, 0.16)).add(k.y);
    // A gust passes in a third of its turn; the rest of the time the snow lies still.
    const part = select(sea, fract(turn), fract(turn).mul(3)), t = min(part, 1), middle = start.add(vec3(t.sub(0.5).mul(PATH * wx), select(sea, waves ? oceanOf(waves)(start.xz.add(vec2(PATH * wx, PATH * wz).mul(t.sub(0.5)))).x.mul(k.w) : 0, k.w.sub(start.y).mul(t)), t.sub(0.5).mul(PATH * wz))), ahead = middle.sub(cameraPosition), far = length(ahead);
    const across = normalize(cross(ahead, vec3(0, 1, 0))), long = k.z.mul(select(sea, 9, 5.5)), high = k.z.mul(select(sea, 2.1, 0.9)).mul(t.mul(0.5).add(0.75));
    // They are thin upright pictures, so from high above they are left out.
    const strong = smoothstep(0.17, 0.36, ahead.y.negate().div(far)).oneMinus().mul(sin(t.mul(Math.PI)).mul(select(sea, smoothstep(12, 34, far).mul(smoothstep(130, 210, far).oneMinus()).mul(1.1), smoothstep(7, 16, far).mul(smoothstep(70, 120, far).oneMinus()).mul(1.6)))), much = varying(strong), light = varying(shownOf(vec3(...SHADE).add(litDrop(normalize(ahead) as Node<'vec3'>).mul(0.8)) as Node<'vec3'>));
    m.positionNode = select(strong.greaterThan(0.004), middle.add(across.mul(q.x).mul(long)).add(vec3(0, q.y.mul(high), 0)), middle);
    const look = varying(vec3(k.y.mul(23).sub(t.mul(select(sea, 0.12, 0.5))), k.y.mul(7), k.x));
    m.colorNode = Fn(() => {
      const n = texture(SLOPES, vec2(q.x.mul(mix(0.2, 0.12, look.z)).add(look.x), q.y.mul(mix(0.28, 0.1, look.z)).add(look.y))).r, top = n.mul(0.8).add(0.25), body = smoothstep(0, 0.14, q.y).mul(smoothstep(top.mul(0.4), top.add(0.2), q.y).oneMinus()), ends = q.x.mul(q.x).oneMinus();
      return vec4(hazed(light as unknown as Node<'vec3'>), much.mul(body).mul(ends).mul(smoothstep(0.2, 0.62, n)).min(0.7));
    })();
    const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.userData.mirrored = false; mesh.userData.moves = true; return mesh;
  }

  update(time: number, eye: Vector3, height: number) {
    this.time.value = time; this.eye.value.copy(eye); this.tall.value = height;
    this.flights.forEach((f, n) => {
      const a = f.phase + (time * f.speed) / f.r, turn = Math.sign(f.speed);
      at.set(f.x + Math.cos(a) * f.r, f.y + Math.sin(time * 0.4 + f.phase * 5) * 1.5, f.z + Math.sin(a) * f.r);
      // Along the circle, leaning inwards.
      way.setFromAxisAngle(Y, Math.atan2(-Math.sin(a) * turn, Math.cos(a) * turn)); this.birds.setMatrixAt(n, pose.compose(at, way.multiply(lean.setFromAxisAngle(Z, turn * 0.4)), one));
    });
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
const at = new Vector3(), one = new Vector3(1, 1, 1), way = new Quaternion(), lean = new Quaternion(), pose = new Matrix4(), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
