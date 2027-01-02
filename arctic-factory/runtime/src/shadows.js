// Four fitted cascades for a 14 km view. Extends three's own cascaded sun light; three ships two cascades.
import { Frustum, Matrix4, OrthographicCamera, Vector3, Vector4, WebGPUCoordinateSystem } from 'three/webgpu';
import { normalWorldGeometry, positionView, positionWorld, uniform } from 'three/tsl';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';
import { closeViewSplits } from './shadow-detail.js';

const CASCADES = 4, FADE = 0.12, UP = new Vector3(0, 1, 0), ORIGIN = new Vector3();

/** Logarithmic splits with a trace of uniform. More uniform share widens the first cascade and coarsens contact shadows. */
export function cascadeSplits(near, far, count = CASCADES, uniformShare = 0.012) {
  return Array.from({ length: count + 1 }, (_, i) =>
    (1 - uniformShare) * near * (far / near) ** (i / count) + uniformShare * (near + (far - near) * i / count));
}

class FjordSunShadow extends SunLightShadow {
  constructor(mapSize) {
    super();
    this.mapSize.set(mapSize, mapSize);
    this._viewportCount = CASCADES;
    this._frameExtents.set(2, 2);
    this._cameras = []; this._matrices = []; this._frustums = []; this._cascadeData = [];
    this._viewports = [];
    for (let i = 0; i < CASCADES; i++) {
      this._cameras.push(new OrthographicCamera()); this._matrices.push(new Matrix4());
      this._frustums.push(new Frustum()); this._cascadeData.push(new Vector4()); this._viewports.push(new Vector4());
    }
    // World size of one texel, and where each cascade hands over: the receiver offset below is measured in texels.
    this.receiverScale = uniform(1); // standalone night views must not offset local lookups by stale solar cascades
    this.texelMetres = uniform(new Vector4(0.1, 0.4, 1.6, 6)); this.handover = uniform(new Vector4(30, 200, 1500, 12000));
    this.nearestSplit = 4; // the first cascade starts here at the latest; closer fragments still use it
    this.casters = null;   // Box3 of everything that can cast
    this.fitTo = null;     // camera the cascades follow; the mirror pass shares the main view's maps
    this.subjectDistance = null; // fixed-view target distance, when supplied by the scene
    this.splitDistances = null;
    this.autoUpdate = false;
  }

  updateMatrices(light, renderedView) {
    const view = this.fitTo ?? renderedView;
    if (!view) return;
    const inset = Math.min(0.25, (Math.ceil(this.radius) + 1) / this.mapSize.x), usable = this.mapSize.x * (1 - 2 * inset);
    const near = view.near, far = Math.min(this.camera.far, view.far);
    const legacy = cascadeSplits(Math.max(near, this.nearestSplit), far);
    legacy[0] = near;
    const splits = closeViewSplits(legacy, this.subjectDistance);
    this.splitDistances = splits;
    const direction = new Vector3().setFromMatrixPosition(light.matrixWorld).negate().normalize();
    const orientation = new Matrix4().lookAt(ORIGIN, direction, Math.abs(direction.y) > 0.99 ? new Vector3(0, 0, 1) : UP);
    const toLight = orientation.clone().transpose(), viewToLight = toLight.clone().multiply(view.matrixWorld);
    const zNear = view.reversedDepth ? 1 : view.coordinateSystem === WebGPUCoordinateSystem ? 0 : -1;
    const rays = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([x, y]) =>
      new Vector3(x, y, zNear).applyMatrix4(view.projectionMatrixInverse).divideScalar(near));

    let ceiling = -Infinity;
    if (this.casters) for (let i = 0; i < 8; i++) {
      const { min, max } = this.casters;
      ceiling = Math.max(ceiling, new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(toLight).z);
    }
    for (let i = 0; i < CASCADES; i++) {
      const begin = i === 0 ? near : this._cascadeData[i - 1].z, end = splits[i + 1];
      const fade = end - FADE * (end - splits[i]);
      this._cascadeData[i].set(i === 0 ? -1e10 : begin, end, fade, 0);
      const corners = rays.flatMap(r => [r.clone().multiplyScalar(begin), r.clone().multiplyScalar(end)]).map(c => c.applyMatrix4(viewToLight));
      const centre = corners.reduce((a, c) => a.add(c), new Vector3()).divideScalar(8);
      let radius = Math.max(...corners.map(c => c.distanceTo(centre)));
      const low = Math.min(...corners.map(c => c.z)), high = Math.max(ceiling, ...corners.map(c => c.z));
      radius /= 1 - 1 / usable;
      const texel = 2 * radius / usable;
      this.texelMetres.value.setComponent(i, texel); this.handover.value.setComponent(i, fade);
      centre.x = Math.round(centre.x / texel) * texel; centre.y = Math.round(centre.y / texel) * texel;
      centre.z = high + 1;
      const camera = this._cameras[i];
      camera.position.copy(centre.applyMatrix4(orientation));
      camera.quaternion.setFromRotationMatrix(orientation);
      camera.left = camera.bottom = -radius; camera.right = camera.top = radius;
      camera.near = 0.5; camera.far = high - low + 2;
      camera.coordinateSystem = this.camera.coordinateSystem;
      camera._reversedDepth = this.camera.reversedDepth;
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      this._viewports[i].set((i % 2) + inset, (i >> 1) + inset, 1 - 2 * inset, 1 - 2 * inset);
      this._updateMatrix(camera, this._matrices[i], this._frustums[i], this._viewports[i]);
    }
  }
}

/**
 * Where a surface looks itself up in the shadow map: pushed out along its normal by the filter's reach in texels
 * of the cascade in use. A smaller offset lets flat ground shade itself in stair steps, one stripe per texel row.
 */
export function shadowReceiver(shadow, texels = 2.2) {
  const depth = positionView.z.negate(), t = shadow.texelMetres, h = shadow.handover;
  const texel = depth.lessThan(h.x).select(t.x, depth.lessThan(h.y).select(t.y, depth.lessThan(h.z).select(t.z, t.w)));
  return positionWorld.add(normalWorldGeometry.mul(texel.mul(texels).add(0.01).mul(shadow.receiverScale)));
}

export function createSun({ mapSize = 2048, shadowDistance = 12000 } = {}) {
  const sun = new SunLight(0xffffff, 1);
  sun.shadow = new FjordSunShadow(mapSize);
  sun.shadow.camera.far = shadowDistance;
  sun.shadow.radius = 1.5;
  sun.castShadow = true;
  sun.name = 'sun';
  return sun;
}
