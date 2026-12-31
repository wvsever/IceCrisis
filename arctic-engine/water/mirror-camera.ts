/** The eye as far below level water as it is above. No drawing here, so any mirror can use it. */
import { Matrix4, Plane, Vector3, Vector4, WebGPUCoordinateSystem, type PerspectiveCamera } from 'three';

const m = new Matrix4(), plane = new Plane(), cut = new Vector4(), corner = new Vector4(), UP = new Vector3(0, 1, 0);

/** Puts `camera` where `eye` is seen in water at this height, looking up the same way. Left and right change places, so what faces it still does. */
export function intoMirror(camera: PerspectiveCamera, eye: PerspectiveCamera, height = 0) {
  const e = m.copy(eye.matrixWorld).elements; for (const k of [1, 5, 9, 13]) e[k]! *= -1; e[13]! += 2 * height; for (const k of [0, 1, 2]) e[k]! *= -1;
  camera.coordinateSystem = eye.coordinateSystem; camera.near = eye.near; camera.far = eye.far; camera.fov = eye.fov; camera.aspect = eye.aspect;
  m.decompose(camera.position, camera.quaternion, camera.scale); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const q = camera.projectionMatrix.copy(eye.projectionMatrix).elements; q[8]! *= -1; q[12]! *= -1; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

/**
 * Lays the front of the view of a camera along level water, so that nothing on its own side of this height is drawn (Lengyel's oblique near plane). Where a point lands in the picture stays the same.
 * Its matrices have to be up to date.
 */
function clip(camera: PerspectiveCamera, height: number, side: 1 | -1): boolean {
  plane.normal.copy(UP).multiplyScalar(side); plane.constant = -height * side; plane.applyMatrix4(camera.matrixWorldInverse); if (!(plane.constant < 0)) return false;
  const q = camera.projectionMatrix.elements; cut.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  corner.set((Math.sign(cut.x) + q[8]!) / q[0]!, (Math.sign(cut.y) + q[9]!) / q[5]!, -1, (1 + q[10]!) / q[14]!); const reach = cut.dot(corner); if (!(reach > 0)) return false;
  // Depth starts at 0 for WebGPU and at -1 for WebGL.
  const half = camera.coordinateSystem === WebGPUCoordinateSystem; cut.multiplyScalar((half ? 1 : 2) / reach);
  q[2] = cut.x; q[6] = cut.y; q[10] = half ? cut.z : cut.z + 1; q[14] = cut.w; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); return true;
}
/** For a camera below the water: draws nothing below this height. If it is above, nothing changes and the result is false. */
export const clipBelow = (camera: PerspectiveCamera, height: number) => clip(camera, height, 1);
/** For a camera above the water: draws nothing above this height, for what is seen through the surface. If it is below, nothing changes and the result is false. */
export const clipAbove = (camera: PerspectiveCamera, height: number) => clip(camera, height, -1);
