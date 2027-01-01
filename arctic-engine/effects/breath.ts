/** Breath in cold air. */
import { BufferAttribute, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh } from 'three';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, Fn, length, positionGeometry, select, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { NOISE } from '../tsl/noise.ts';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>; type V4 = Node<'vec4'>;
const PUFFS = 72;
/** Breath in cold air. Each puff is written once, when it leaves the nose, and is moved on the graphics card. */
function breathMaterial(clock: F, light: V3): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ name: 'breath', transparent: true, depthWrite: false, side: DoubleSide }), from = attribute('place', 'vec4') as unknown as V4, way = attribute('look', 'vec4') as unknown as V4, age = clock.sub(from.w).toVar();
  const part = varying(age.div(1.7)), gone = age.mul(1.6).negate().exp().oneMinus().div(1.6), size = way.w.mul(age.mul(0.55).add(0.16).sub(age.mul(age).mul(0.1)));
  m.vertexNode = Fn(() => { const v = cameraViewMatrix.mul(vec4(from.xyz.add(way.xyz.mul(gone)).add(vec3(age.mul(0.2), age.mul(0.13), age.mul(0.08))), 1)).toVar(); v.xy.addAssign(positionGeometry.xz.mul(size));
    // One that is gone is not drawn at all: its size would grow over the whole picture, for nothing.
    return select(age.greaterThanEqual(0).and(age.lessThan(1.7)), cameraProjectionMatrix.mul(v), vec4(0, 0, 2, 1)); })();
  const p = varying(positionGeometry.xz) as unknown as V2, seed = varying(from.w.mul(7.3).fract());
  m.colorNode = Fn(() => { const cloud = texture(NOISE, p.mul(0.16).add(vec2(seed, part.mul(0.12)))).r; return vec4(light, smoothstep(1, 0, length(p)).mul(smoothstep(0.25, 0.75, cloud)).mul(smoothstep(0, 0.08, part)).mul(smoothstep(1, 0.2, part)).mul(0.32)); })();
  return m;
}

/** Puffs of breath of everybody together. The newest takes the place of the oldest. */
export class Breath {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>; private readonly place = new InstancedBufferAttribute(new Float32Array(PUFFS * 4).fill(-99), 4).setUsage(DynamicDrawUsage); private readonly look = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4).setUsage(DynamicDrawUsage);
  private readonly clock = uniform(0); private next = 0;
  /** `light`: what a puff gives back of the light around it. */
  constructor(light: V3 = vec3(0.8, 0.84, 0.88)) {
    const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]); g.setAttribute('place', this.place); g.setAttribute('look', this.look); g.instanceCount = PUFFS;
    this.mesh = new Mesh(g, breathMaterial(this.clock as unknown as F, light)); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2.5;
  }
  /** A puff that leaves (x, y, z) now, with a speed in metres a second. `size` is 1 for a grown bear. */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number) { const n = this.next++ % PUFFS; this.place.setXYZW(n, x, y, z, this.clock.value); this.look.setXYZW(n, vx, vy, vz, size); this.place.needsUpdate = this.look.needsUpdate = true; }
  /** The time in seconds, once for each picture. */
  update(now: number) { this.clock.value = now; }
  clear() { this.place.array.fill(-99); this.place.needsUpdate = true; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
