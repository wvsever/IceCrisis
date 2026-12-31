import { DoubleSide } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { cameraProjectionMatrix, cameraViewMatrix, max, mix, positionGeometry, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { speckLight, type LightProfile } from '../light';
import type { EffectUniforms } from './materials';
import type { Spindrift } from './spindrift-compute';

/** Soft, low-profile drifting snow, elongated along the shared wind.
 * Transparent depth-tested billboards; no shadows or water reflection. */
export function spindriftNodeMaterial(uniforms: EffectUniforms, light: LightProfile, drift: Spindrift) {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false, alphaTest: 0.004 });
  const sample = drift.sample;
  const view = cameraViewMatrix.mul(vec4(sample.xyz, 1));
  const wind = cameraViewMatrix.mul(vec4(0.928, 0, 0.371, 0)).xy;
  const along = wind.div(max(wind.length(), 0.001));
  const axis = mix(vec2(1, 0), along, smoothstep(0.01, 0.1, wind.length()));
  const offset = axis.mul(positionGeometry.x.mul(0.30))
    .add(vec2(axis.y.negate(), axis.x).mul(positionGeometry.y.mul(0.085)));
  material.vertexNode = cameraProjectionMatrix.mul(vec4(view.x.add(offset.x), view.y.add(offset.y), view.z, view.w));
  const distance = view.z.negate();
  material.colorNode = mix(vec3(...speckLight(light)), vec3(light.haze.r, light.haze.g, light.haze.b),
    smoothstep(40, 420, varying(distance)));
  material.opacityNode = texture(uniforms.uSprites.value, uv()).g.mul(varying(sample.w));
  return { material, workload: drift };
}
