import { Matrix4, Vector3, type PerspectiveCamera, type Object3D } from 'three';
import type { StorageBufferAttribute } from 'three/webgpu';
import { attribute, instanceIndex, positionGeometry, storage, uint, uniform } from 'three/tsl';
import { STRAND_AXIS_FADE } from './strand-facing';

/** Native-only diagnostic ribbon orientation, consuming AR-02's already
 * posed GPU storage. No new compute dispatch, per-root upload or readback.
 * Own one instance per draw view; update camera after world matrices.
 * Valid for perspective cameras and rigid/uniformly scaled mesh transforms.
 * Orthographic, nonuniform scaling and dynamic-guide curvature require
 * separate qualification. */
export function createFacingStrandRibbons(output: StorageBufferAttribute, body: Object3D) {
  const eye=uniform(new Vector3()), inverse=new Matrix4();
  const read=storage(output,'vec4').toReadOnly();
  const i=instanceIndex.mul(uint(4));
  const root=read.element(i).xyz, n=read.element(i.add(uint(1))).xyz;
  const g=read.element(i.add(uint(2))).xyz;
  const t=positionGeometry.y, detail=attribute('strandDetail','vec2');
  const toEye=eye.sub(root);
  const a=g.div(g.length().max(1e-8)), b=toEye.div(toEye.length().max(1e-8));
  const cross=a.cross(b);
  const side=cross.div(cross.length().max(STRAND_AXIS_FADE));
  const position=root.add(g.mul(t)).add(n.mul(g.length().mul(0.5).mul(t).mul(t.oneMinus())))
    .add(side.mul(detail.x.mul(t.oneMinus()).mul(positionGeometry.x)));
  return {
    position,
    updateCamera(camera: PerspectiveCamera){
      if(!camera.isPerspectiveCamera)throw Error('Strand facing requires a perspective camera');
      inverse.copy(body.matrixWorld);
      const e=inverse.elements;
      const x=Math.hypot(e[0]!,e[1]!,e[2]!),y=Math.hypot(e[4]!,e[5]!,e[6]!),z=Math.hypot(e[8]!,e[9]!,e[10]!);
      const xy=e[0]!*e[4]!+e[1]!*e[5]!+e[2]!*e[6]!;
      const xz=e[0]!*e[8]!+e[1]!*e[9]!+e[2]!*e[10]!;
      const yz=e[4]!*e[8]!+e[5]!*e[9]!+e[6]!*e[10]!;
      if(!e.every(Number.isFinite)||x<1e-8||Math.max(Math.abs(x-y),Math.abs(x-z))>x*1e-5||
          Math.max(Math.abs(xy),Math.abs(xz),Math.abs(yz))>x*x*1e-5)
        throw Error('Strand facing requires a rigid or uniformly scaled body frame');
      eye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse.invert());
      if(!eye.value.toArray().every(Number.isFinite))throw Error('Invalid local strand camera');
    },
  };
}
