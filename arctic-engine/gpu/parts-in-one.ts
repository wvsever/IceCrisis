/** Parts of one large shape that are drawn in one call, and only those that the camera sees. They have one material and lie where their corners say. */
import { Frustum, Matrix4, Mesh, type BufferGeometry, type Camera, type Material, type Sphere } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canDrawRuns, setRuns, type Run } from './three-internals.ts';
import type { WebGPURenderer } from 'three/webgpu';

const frustum = new Frustum(), look = new Matrix4();
export class PartsInOne {
  readonly mesh: Mesh; private readonly parts: { ball: Sphere; run: Run }[]; private shown = '';
  /** Null where the renderer can only draw them one by one. */
  static of(renderer: WebGPURenderer, shapes: readonly BufferGeometry[], material: Material): PartsInOne | null { return canDrawRuns(renderer) && shapes.length > 1 ? new PartsInOne(shapes, material) : null; }
  /** `shapes`: with an index each, and the same attributes. */
  constructor(shapes: readonly BufferGeometry[], material: Material) {
    const all = mergeGeometries([...shapes]); if (!all) throw new Error('These parts do not know the same about their corners');
    let start = 0; this.parts = shapes.map((g) => { if (!g.boundingSphere) g.computeBoundingSphere(); const { count } = g.index!, run: Run = [start, count, 0, 1]; start += count; return { ball: g.boundingSphere!.clone(), run }; });
    this.mesh = new Mesh(all, material); this.mesh.frustumCulled = false; setRuns(this.mesh, this.parts.map((p) => p.run));
  }
  /** Only what this camera sees from now on, in the order in which the parts were given. */
  choose(camera: Camera) {
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(look.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const here = this.parts.filter((p) => frustum.intersectsSphere(p.ball)), shown = here.map((p) => p.run[0]).join(); if (shown === this.shown) return; this.shown = shown; setRuns(this.mesh, here.map((p) => p.run)); this.mesh.visible = here.length > 0;
  }
}
