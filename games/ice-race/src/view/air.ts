/** What is in the air above any course: gulls, and fine snow around the camera. */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { abs, attribute, cameraViewMatrix, float, length, max, mod, positionGeometry, positionLocal, referenceAttribute, sin, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cloud, inPoint, whole } from './particles.ts';

/** The circle in which a gull flies. */
export interface Flight { x: number; z: number; r: number; y: number; speed: number; phase: number }

/** A gull seen from any side: a body and two bent wings. The material beats the wings. */
function gull() {
  const body = new SphereGeometry(1, 10, 8); body.scale(0.075, 0.07, 0.27);
  const wing = (k: number) => {
    const g = new BufferGeometry(), at = [[0, 0, 0.12], [0, 0, -0.1], [0.34, 0.07, 0.15], [0.34, 0.07, -0.05], [0.78, 0.02, -0.12], [0.1, 0, -0.3], [-0.1, 0, -0.3]].map(([x, y, z]) => [x! * k, y!, z!]);
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, 2, 1, 1, 2, 3, 3, 2, 4].flatMap((n) => at[n]!)), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(18), 2)); g.computeVertexNormals(); return g;
  };
  return mergeGeometries([body.toNonIndexed(), wing(1), wing(-1)])!;
}

export class Air {
  readonly root = new Group();
  private readonly time = uniform(0);
  private readonly eye = uniform(new Vector3());
  private readonly tall = uniform(800);
  private readonly birds: InstancedMesh;
  private readonly flights: readonly Flight[];

  constructor(flights: readonly Flight[]) {
    this.flights = flights; let seed = 23; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const white = new MeshStandardNodeMaterial({ color: 0xf1f4f5, roughness: 0.8, side: DoubleSide }), birds = gull();
    // Three.js has put the bird in its place by now, so the beat goes along the upright of the bird.
    const phase = attribute<'float'>('phase', 'float'), out = abs(positionGeometry.x), beat = smoothstep(-0.2, 0.5, sin(this.time.mul(0.9).add(phase.mul(3)))), stroke = sin(this.time.mul(9).add(phase.mul(7)).sub(out.mul(1.6)));
    white.positionNode = positionLocal.add((referenceAttribute('instanceMatrix', 'mat4') as unknown as Node<'mat4'>).mul(vec4(0, out.mul(stroke.mul(0.75).mul(beat).add(0.12)), 0, 0)).xyz);
    birds.setAttribute('phase', new InstancedBufferAttribute(new Float32Array(this.flights.map((f) => f.phase)), 1));
    this.birds = new InstancedMesh(birds, white, this.flights.length); this.birds.frustumCulled = false; this.birds.userData.mirrored = false; this.root.add(this.birds);

    // Fine snow in the air: a box of it goes with the camera, and what leaves on one side comes back on the other.
    const COUNT = 1400, at = new Float32Array(COUNT * 3); for (let n = 0; n < at.length; n++) at[n] = random();
    const box = vec3(44, 16, 44), place = attribute<'vec3'>('place', 'vec3'), blown = place.mul(box).add(vec3(this.time.mul(1.6).add(sin(this.time.mul(0.7).add(place.y.mul(20))).mul(0.6)), this.time.mul(-0.8), this.time.mul(1.1)));
    const p = mod(blown.sub(this.eye).add(box.mul(0.5)), box).sub(box.mul(0.5)), d = length(p), view = cameraViewMatrix.mul(vec4(p.add(this.eye), 1)), r = length(inPoint.sub(0.5));
    this.root.add(cloud({ place: new InstancedBufferAttribute(at, 3) }, 4, {
      view, size: this.tall.mul(0.045).div(max(float(0.5), view.z.negate())).clamp(1, 7), colour: vec3(1), alpha: whole(smoothstep(1.5, 4, d).mul(0.55).mul(float(1).sub(smoothstep(14, 22, d)))).mul(float(1).sub(r.mul(2))),
    }));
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
const at = new Vector3(), one = new Vector3(1.5, 1.5, 1.5), way = new Quaternion(), lean = new Quaternion(), pose = new Matrix4(), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
