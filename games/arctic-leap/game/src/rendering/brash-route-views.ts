import { Matrix4, WebGPUCoordinateSystem } from 'three';
import { FollowCamera } from '../camera/camera';
import { floePose, floeTop, type Course } from '../simulation/course';
import { headingOf } from '../simulation/math';
import type { BrashView } from './brash-profile';

/** Representative authored course locations and bearings using the actual
 * follow camera. This is a static camera sample, not a gameplay replay or
 * obstruction-resolved camera trajectory. No simulation state is modified. */
export function brashRouteViews(course: Course, width = 640, height = 360, webgpu = false): BrashView[] {
  const views: BrashView[] = [];
  for (const [i, floe] of course.floes.entries()) {
    const adjacent = course.floes[i + 1] ?? course.floes[i - 1] ?? floe;
    const time = i * 5, at = floePose(floe, time), next = floePose(adjacent, time);
    const heading = headingOf(next.x - at.x, next.z - at.z);
    for (const [name, offset] of [['forward', 0], ['left', -Math.PI / 2], ['right', Math.PI / 2], ['back', Math.PI]] as const) {
      const camera = new FollowCamera();
      if (webgpu) camera.view.coordinateSystem = WebGPUCoordinateSystem;
      camera.resize(width, height);
      camera.update({ x: at.x, y: floeTop(floe), z: at.z }, heading + offset, Math.PI / 4, 0, { mode: 'ice' });
      camera.view.updateMatrixWorld(true);
      views.push({ label: `floe-${i}-${name}`, projection: new Matrix4().multiplyMatrices(camera.view.projectionMatrix, camera.view.matrixWorldInverse), coordinateSystem: camera.view.coordinateSystem });
    }
  }
  return views;
}
