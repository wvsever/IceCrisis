import { DoubleSide, Vector2 } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, fract,
  max, mix, positionGeometry, smoothstep, texture, uniform, uv, varying, vec3, vec4,
} from 'three/tsl';
import { DAYLIGHT, speckLight, type LightProfile } from '../light';
import type { EffectUniforms } from './materials';
import { EFFECT_ORIGIN_ATTRIBUTE } from './pool';
import { snowfallGust } from './snowfall-wind';
import type { ComputeSnowfall } from './snowfall-compute';

/**
 * GPU-07: isolated TSL port of the ambient snowfall pass.
 * The caller owns the shared sprite texture and pool. Use only with a qualified
 * node-capable renderer; the existing WebGLRenderer still uses snowfallMaterial.
 * All movement is analytic from gameplay time, not the renderer's wall clock.
 */
export function snowfallNodeMaterial(uniforms: EffectUniforms, light: LightProfile = DAYLIGHT, computed?: ComputeSnowfall) {
  const time = uniform(uniforms.uTime.value);
  const pixels = uniform(uniforms.uPixels.value);
  const gust = uniform(new Vector2());
  const material = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, fog: false, alphaTest: 0.004,
  });
  const seed = attribute(EFFECT_ORIGIN_ATTRIBUTE, 'vec4');
  const own = fract(seed.x.mul(7.31).add(seed.z.mul(3.17)));
  const box = vec3(17, 7, 17);
  const drift = vec3(0.45, 0, 0.18).mul(own.mul(0.6).add(0.8))
    .sub(vec3(0, own.mul(0.5).add(0.55), 0));
  const sway = vec3(
    time.mul(own.add(0.7)).add(own.mul(40)).sin(),
    0,
    time.mul(float(0.9).sub(own.mul(0.4))).add(own.mul(17)).cos(),
  ).mul(0.22);
  const center = cameraPosition.add(vec3(
    // Multiplication by a direction basis vector selects the matching matrix column.
    cameraViewMatrix.mul(vec4(1, 0, 0, 0)).z.mul(-6), -0.5,
    cameraViewMatrix.mul(vec4(0, 0, 1, 0)).z.mul(-6),
  ));
  // fract, unlike a signed remainder, wraps negative world positions correctly.
  const gustOffset = vec3(gust.x, 0, gust.y).mul(own.mul(0.30).add(0.85));
  const world = computed ? computed.sample.xyz : seed.xyz.mul(box).add(drift.mul(time)).add(sway).add(gustOffset);
  const size = computed ? computed.sample.w : seed.w;
  const off = fract(world.sub(center).div(box))
    .sub(0.5).mul(box);
  const at = center.add(off);
  const away = at.sub(cameraPosition).length();
  const edge = vec3(1).sub(smoothstep(vec3(0.40), vec3(0.5), off.abs().div(box)));
  const view = cameraViewMatrix.mul(vec4(at, 1));
  const distance = view.z.negate();
  const least = max(distance, 0).mul(5.2).div(max(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(pixels), 0.0001));
  const wide = max(size, least);
  const alpha = edge.x.mul(edge.y).mul(edge.z).mul(0.95)
    .mul(smoothstep(2, 3.6, away)).mul(smoothstep(0, 0.3, at.y))
    .mul(max(size.div(wide), 0.75));
  // Stretch the existing flake sprites along the projected wind in storms.
  // Normal snowfall retains the original geometry and opacity.
  const wind = cameraViewMatrix.mul(vec4(0.928, 0, 0.371, 0)).xy;
  const windLength = wind.length();
  const along = wind.div(max(windLength, 0.001));
  const corner = positionGeometry.xy.mul(wide).add(computed
    ? along.mul(positionGeometry.xy.dot(along)).mul(wide).mul(computed.storm).mul(2.5).mul(smoothstep(0.01, 0.1, windLength))
    : positionGeometry.xy.mul(0));
  material.vertexNode = cameraProjectionMatrix.mul(vec4(
    view.x.add(corner.x), view.y.add(corner.y), view.z, view.w,
  ));
  const white = vec3(...speckLight(light));
  const haze = vec3(light.haze.r, light.haze.g, light.haze.b);
  material.colorNode = mix(white, haze, smoothstep(40, 420, varying(distance)));
  material.opacityNode = texture(uniforms.uSprites.value, uv()).r.mul(varying(alpha))
    .mul(computed ? computed.storm.mul(0.25).add(1) : 1);

  return {
    material,
    prepare: computed?.prepare,
    /** Explicitly synchronized once per render by the owning effect pass. */
    sync() {
      time.value = uniforms.uTime.value;
      pixels.value = Math.max(1, uniforms.uPixels.value);
      snowfallGust(uniforms.uTime.value, gust.value);
    },
  };
}
