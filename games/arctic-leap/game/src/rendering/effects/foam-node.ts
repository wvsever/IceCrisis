import { waterLight } from '../ocean-palette';
import { Color, DoubleSide } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  attribute, cameraProjectionMatrix, cameraViewMatrix, float, max, mix, positionGeometry,
  positionWorld, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { DAYLIGHT, markShare, underSky, type LightProfile } from '../light';
import { coverStrength, groundLight } from '../picture-mix';
import type { EffectUniforms } from './materials';
import { EFFECT_ORIGIN_ATTRIBUTE } from './pool';

/** `mixedCover` of `picture-mix.ts` for the graphics card. */
export const mixedCoverNode = (cover: Node<'float'>, strength: number | Node<'float'>) => {
  const mine = cover.mul(strength);
  return mine.div(cover.oneMinus().add(mine));
};

/** GPU-04 supplies the cosmetic surface field; gameplay water remains flat. */
export type FoamSurfaceNode = (
  point: typeof positionWorld.xz,
  time: typeof positionWorld.y,
  origin: typeof positionWorld.xz,
) => typeof positionWorld.y;

/**
 * TSL port of the pooled splash foam and persistent wake pass.
 * The caller owns the sprite texture, geometry and water-height implementation.
 * Do not activate with the legacy WebGLRenderer or an unqualified water field.
 */
export function foamNodeMaterial(uniforms: EffectUniforms, surfaceHeight: FoamSurfaceNode, light: LightProfile = DAYLIGHT) {
  const time = uniform(uniforms.uTime.value);
  const origin = uniform(uniforms.uWaterOrigin.value);
  const material = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, fog: false, alphaTest: 0.001,
  });
  const from = attribute(EFFECT_ORIGIN_ATTRIBUTE, 'vec4'), go = attribute('go', 'vec4'), look = attribute('look', 'vec4');
  const elapsed = time.sub(from.w);
  const alive = step(0, elapsed).mul(float(1).sub(step(go.w, elapsed))).mul(step(0.0001, go.w));
  // Inactive and expired slots must still evaluate to finite vertices.
  const age = elapsed.clamp(0, max(go.w, 0));
  const progress = age.div(max(go.w, 0.0001)).clamp(0, 1);
  const slow = float(1).sub(age.mul(-2.2).exp()).div(2.2);
  const size = look.x.mul(progress.sqrt().mul(0.45).add(0.55));
  const corner = positionGeometry.xy.mul(size).mul(vec2(1, max(1, go.y)));
  const c = look.y.cos(), s = look.y.sin();
  const base = from.xyz.add(vec3(go.x, 0, go.z).mul(slow)).add(vec3(
    c.mul(corner.x).sub(s.mul(corner.y)), 0,
    s.mul(corner.x).add(c.mul(corner.y)),
  ));
  // Sample at each displaced corner, not at the centre or bear position.
  const height = surfaceHeight(base.xz, time.add(0), origin.add(vec2(0)));
  const at = base.add(vec3(0, height, 0));
  const view = cameraViewMatrix.mul(vec4(at, 1));
  material.vertexNode = cameraProjectionMatrix.mul(view);

  const local = varying(positionGeometry.xy.mul(2));
  const pattern = varying(vec2(1, 1.7).mul(look.z).add(positionGeometry.xy.mul(look.x).mul(0.75)));
  const u = varying(progress);
  const r = local.length();
  const net = texture(uniforms.uSprites.value, pattern).b.mul(0.65)
    .add(texture(uniforms.uSprites.value, pattern.mul(2.7).add(0.3)).b.mul(0.35));
  const gone = r.mul(r).mul(0.34).add(u.mul(u).mul(0.42)).add(0.40);
  // WGSL smoothstep requires ordered bounds; express inverse fades explicitly.
  const color = waterLight(light).foam, share = markShare(light);
  const cover = smoothstep(gone, gone.add(0.16), net)
    .mul(float(1).sub(smoothstep(0.6, 1, r)))
    .mul(float(1).sub(smoothstep(0.7, 1, u)))
    .mul(smoothstep(0, 0.06, u))
    .mul(varying(look.w.mul(alive)));
  // Mixed as light, thin old foam would lie on the dark water as a grey patch.
  material.opacityNode = mixedCoverNode(cover, coverStrength(new Color(...color), groundLight('water', share).steep, share));
  material.colorNode = mix(vec3(...color), vec3(light.haze.r, light.haze.g, light.haze.b),
    smoothstep(40, 420, varying(view.z.negate())));

  return {
    material,
    sync() {
      time.value = uniforms.uTime.value;
      origin.value = uniforms.uWaterOrigin.value;
    },
  };
}
