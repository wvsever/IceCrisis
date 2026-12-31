import { PerspectiveCamera, WebGLCoordinateSystem } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, mix, normalWorldGeometry, positionGeometry, positionWorld, smoothstep, vec2, vec3 } from 'three/tsl';
import { sineNoise2D as noise } from '../../../../../arctic-engine/tsl/value-noise.ts';

/** Snow on top, blue broken ice at the sides, dark and wet at the water.
 * Reads the compacted aPack (tone, bare) attribute and existing instance
 * transforms. No extra textures, displacement or simulation-dependent state.
 * Keep bare floes dark and wet so they cannot resemble playable snow tops. */
export function createPackNodeMaterial(detailStrength = 1) {
  const material = new MeshStandardNodeMaterial({ roughness: 0.62, flatShading: true });
  const appearance = attribute('aPack', 'vec2'), tone = appearance.x.clamp(0, 1), bare = appearance.y.clamp(0, 1);
  const p = positionWorld.xz;
  const up = smoothstep(0.45, 0.85, normalWorldGeometry.y.abs());
  const distance = cameraPosition.sub(positionWorld).length();
  const broad = noise(p.mul(0.32).add(tone.mul(9)));
  const fine = mix(0.5, noise(p.mul(vec2(1.3, 2.4))), smoothstep(35, 110, distance).oneMinus());
  const exposed = smoothstep(0.50, 0.68, broad.mul(0.7).add(fine.mul(0.3)).add(tone.sub(0.5).mul(0.22)));
  const wind = vec2(p.x.mul(0.9).sub(p.y.mul(0.44)), p.x.mul(0.44).add(p.y.mul(0.9)));
  const drift = noise(wind.mul(vec2(0.28, 1.1)).add(tone.mul(5)));
  const snow = mix(vec3(0.68, 0.78, 0.88), vec3(0.90, 0.93, 0.96),
    smoothstep(0.25, 0.65, drift.mul(0.75).add(fine.mul(0.25))));
  const scoured = mix(snow, vec3(0.36, 0.62, 0.74), exposed.mul(0.7));
  const top = mix(scoured, mix(vec3(0.20, 0.38, 0.48), vec3(0.42, 0.58, 0.66), fine), bare.mul(0.85));
  const side = mix(vec3(0.30, 0.62, 0.74), vec3(0.76, 0.90, 0.95),
    positionGeometry.y.mul(0.7).add(fine.sub(0.5).mul(0.5)).clamp(0, 1));
  const wet = smoothstep(0.03, fine.mul(0.06).add(0.10), positionWorld.y).oneMinus();
  // Same bounded strata and refrozen-seam treatment.
  // detailStrength=0 is an isolated comparison control; runtime uses 1.
  const detail = smoothstep(18, 75, distance).oneMinus().mul(Math.min(1, Math.max(0, detailStrength)));
  const layer = smoothstep(0.06, 0.30, positionGeometry.y.mul(11).add(broad.mul(1.6)).sin().abs()).oneMinus().mul(detail);
  const seamA = p.dot(vec2(0.80, 0.43)).add(tone.mul(6)).add(broad.mul(1.7)).sin().abs();
  const seamB = p.dot(vec2(-0.31, 0.91)).add(tone.mul(3)).sub(broad.mul(1.3)).sin().abs();
  const seam = smoothstep(0.04, 0.18, seamA.min(seamB)).oneMinus().mul(detail);
  const layeredSide = mix(side, vec3(0.23, 0.47, 0.59), layer.mul(0.32));
  const fracturedTop = mix(top, vec3(0.20, 0.46, 0.58), seam.mul(0.42).mul(exposed.max(bare)));
  material.colorNode = mix(mix(layeredSide, fracturedTop, up), vec3(0.09, 0.30, 0.38), wet.mul(0.75));
  material.roughnessNode = mix(mix(0.68, 0.43, bare), 0.28, wet);
  return material;
}

/** The CPU frustum compactors use Three's default WebGL depth convention.
 * Keep their physical frustum consistent when a node renderer changes the
 * actual camera to WebGPU clip space. Reuse scratch camera and preserve the
 * original camera, including its world transform, for rendering. */
export class SceneryCullCamera {
  private readonly scratch = new PerspectiveCamera();

  view(camera: PerspectiveCamera): PerspectiveCamera {
    if (camera.coordinateSystem === WebGLCoordinateSystem) return camera;
    camera.updateWorldMatrix(true, false);
    const scratch = this.scratch.copy(camera, false);
    scratch.coordinateSystem = WebGLCoordinateSystem;
    scratch.matrixAutoUpdate = false;
    scratch.matrix.copy(camera.matrixWorld);
    scratch.position.setFromMatrixPosition(camera.matrixWorld);
    scratch.updateProjectionMatrix();
    scratch.updateMatrixWorld(true);
    return scratch;
  }
}
