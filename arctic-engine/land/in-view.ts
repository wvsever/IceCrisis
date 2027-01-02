/** Many things of one shape that stand far apart, such as icebergs at sea: only those in the picture are drawn, still in one call. */
import { Frustum, Matrix4, Sphere, type Camera, type InstancedMesh } from 'three';

const frustum = new Frustum(), look = new Matrix4();
/** Put all of them in `mesh` first. They may throw no shadow in a map that follows the player, as that one takes a new order for something that has moved. */
export class InView {
  private readonly mesh: InstancedMesh; private readonly places: Matrix4[]; private readonly balls: Sphere[]; private shown = '';
  constructor(mesh: InstancedMesh) {
    this.mesh = mesh; if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere(); const ball = mesh.geometry.boundingSphere!;
    this.places = Array.from({ length: mesh.count }, (_, n) => { const m = new Matrix4(); mesh.getMatrixAt(n, m); return m; }); this.balls = this.places.map((m) => ball.clone().applyMatrix4(m)); mesh.computeBoundingSphere();
  }
  /** Leaves out what this camera does not see; without a camera all of them are there again. */
  choose(camera: Camera | null) {
    const { mesh, places, balls } = this; let here = places.map((_, n) => n);
    if (camera) { camera.updateMatrixWorld(); mesh.updateWorldMatrix(true, false); frustum.setFromProjectionMatrix(look.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld), camera.coordinateSystem, camera.reversedDepth); here = here.filter((n) => frustum.intersectsSphere(balls[n]!)); }
    const shown = here.join(); if (shown === this.shown) return; this.shown = shown;
    here.forEach((n, k) => mesh.setMatrixAt(k, places[n]!)); mesh.count = here.length; mesh.instanceMatrix.needsUpdate = true;
  }
}
