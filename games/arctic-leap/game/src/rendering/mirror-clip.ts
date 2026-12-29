import { Plane, Vector4, WebGPUCoordinateSystem, type PerspectiveCamera } from 'three';

const plane = new Plane(), cut = new Vector4(), corner = new Vector4();

/**
 * Moves the near plane of a camera onto a plane in the world, so that nothing behind that plane is drawn (Lengyel's oblique frustum).
 * Where a point lands in the picture stays the same; only its depth changes.
 * The clipping planes of the renderer would do the same, but then every material needs another shader for this picture than for the main one,
 * and Three works out which one again for every material, twice in each frame.
 * The camera has to be behind the plane, with its matrices up to date. Otherwise nothing changes and the result is false.
 */
export function clipAt(camera: PerspectiveCamera, world: Plane): boolean {
  plane.copy(world).applyMatrix4(camera.matrixWorldInverse);
  if (!Number.isFinite(plane.constant) || plane.constant >= 0) return false;
  const e = camera.projectionMatrix.elements;
  cut.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  // The corner of the picture furthest inside the plane keeps the largest depth.
  corner.set((Math.sign(cut.x) + e[8]!) / e[0]!, (Math.sign(cut.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!);
  const reach = cut.dot(corner);
  if (!Number.isFinite(reach) || reach <= 0) return false;
  // Depth starts at -1 for WebGL and at 0 for WebGPU.
  const whole = camera.coordinateSystem === WebGPUCoordinateSystem;
  cut.multiplyScalar((whole ? 1 : 2) / reach);
  if (![cut.x, cut.y, cut.z, cut.w].every(Number.isFinite)) return false;
  e[2] = cut.x; e[6] = cut.y; e[10] = cut.z + (whole ? 0 : 1); e[14] = cut.w;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return true;
}
