import { Color, DoubleSide } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute, cameraProjectionMatrix, cameraViewMatrix, float, max, mix, positionGeometry,
  smoothstep, step, texture, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { DAYLIGHT, markShare, speckLight, underSky, type LightProfile } from '../light';
import { coverStrength, groundLight } from '../picture-mix';
import { mixedCoverNode, type FoamSurfaceNode } from './foam-node';
import type { EffectUniforms } from './materials';
import { EFFECT_ORIGIN_ATTRIBUTE } from './pool';
import { WIND_ALONG, WIND_CROSS } from './snowfall-wind';
import type { ComputeBursts } from './burst-compute';

/**
 * GPU-07: the existing air pool's five sprite kinds, using analytic drag and
 * the shared cosmetic water-height contract. The caller owns all buffers and
 * the sprite texture. Activate only with a qualified node renderer.
 */
export function airNodeMaterial(uniforms: EffectUniforms, surfaceHeight: FoamSurfaceNode, light: LightProfile = DAYLIGHT, bursts?: ComputeBursts) {
  const time = uniform(uniforms.uTime.value);
  const origin = uniform(uniforms.uWaterOrigin.value);
  const pixels = uniform(uniforms.uPixels.value);
  const material = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, fog: false, alphaTest: 0.001,
  });
  const from = bursts?.from ?? attribute(EFFECT_ORIGIN_ATTRIBUTE, 'vec4'), go = bursts?.go ?? attribute('go', 'vec4');
  const look = bursts?.look ?? attribute('look', 'vec4'), more = bursts?.more ?? attribute('more', 'vec4');
  const elapsed = time.sub(from.w);
  const active = step(0, elapsed).mul(float(1).sub(step(go.w, elapsed))).mul(step(0.0001, go.w));
  // Zeroed, delayed and expired slots must still yield finite expressions.
  const age = elapsed.clamp(0, max(go.w, 0));
  const u = age.div(max(go.w, 0.0001)).clamp(0, 1);
  const k = max(more.y, 0.0001);
  const kind = look.z;
  const drop = float(1).sub(step(0.5, kind));
  const spray = step(2.5, kind).mul(float(1).sub(step(3.5, kind)));
  const breath = step(3.5, kind);
  const water = drop.add(spray);
  const fall = mix(float(9.81), float(-0.5), breath);
  const decay = k.mul(age).negate().exp();
  const slow = float(1).sub(decay).div(k);
  // Match the ambient snowfall wind field. Sample its velocity at birth:
  // short-lived particles retain their initial launch velocity and approach
  // this local-in-time wind with their existing drag coefficient. This is a
  // GPU-evaluated analytical approximation, not persistent compute state.
  const a = WIND_ALONG, c = WIND_CROSS;
  const alongGust = from.w.mul(a.frequency).add(a.phase).cos().mul(a.frequency);
  const crossGust = from.w.mul(c.frequency).add(c.phase).cos().mul(c.frequency);
  const wind = vec3(0.45, 0, 0.18)
    .add(vec3(a.x, 0, a.z).mul(alongGust))
    .add(vec3(c.x, 0, c.z).mul(crossGust));
  const terminal = wind.sub(vec3(0, fall.div(k), 0));
  const relative = go.xyz.sub(terminal);
  const at = from.xyz.add(relative.mul(slow)).add(terminal.mul(age));
  const velocity = relative.mul(decay).add(terminal);
  const remaining = float(1).sub(u);
  const size = mix(look.x, look.y, float(1).sub(remaining.mul(remaining)));
  const dropFade = float(1).sub(smoothstep(0.7, 1, u));
  const puffFade = float(1).sub(u.mul(u)).mul(smoothstep(0, mix(float(0.04), float(0.2), breath), u));
  // A drip over ice retains its authoritative support height.
  const waterMask = water.mul(float(1).sub(step(0.000001, more.x.abs())));
  const ground = mix(more.x, surfaceHeight(at.xz, time.add(0), origin.add(vec2(0))), waterMask);
  const view = cameraViewMatrix.mul(vec4(at, 1));
  const distance = view.z.negate();
  const projectionY = cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y;
  const least = max(distance, 0).mul(3).div(max(projectionY.mul(pixels), 0.0001));
  const wide = max(max(size, least), 0.00001);
  const opacity = active.mul(look.w).mul(mix(puffFade, dropFade, drop))
    .mul(smoothstep(-0.03, 0.02, at.y.sub(ground))).mul(size.div(wide));

  const path = cameraViewMatrix.mul(vec4(velocity, 0)).xy;
  const speed = path.length();
  const turn = vec2(more.z.cos(), more.z.sin());
  const along = mix(turn, path.div(max(speed, 0.05)), water.mul(step(0.05, speed)));
  const corner = vec2(positionGeometry.x.mul(wide.add(speed.mul(drop.mul(0.016).add(spray.mul(0.05))))),
    positionGeometry.y.mul(wide));
  const off = along.mul(corner.x).add(vec2(along.y.negate(), along.x).mul(corner.y));
  const high = at.y.add(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xy.dot(off)).sub(ground);
  material.vertexNode = cameraProjectionMatrix.mul(vec4(view.x.add(off.x), view.y.add(off.y), view.z, view.w));

  const vKind = varying(kind), vProgress = varying(u), vTurn = varying(more.z);
  const lit = varying(positionGeometry.x.mul(more.z.sin()).add(positionGeometry.y.mul(more.z.cos())).add(0.5));
  const white = vec3(...speckLight(light));
  const dropColor = white.mul(0.95).mul(vec3(0.92, 0.98, 1)).mul(uv().y.mul(0.25).add(0.85));
  const snowColor = mix(vec3(...underSky(light, 0.42, 0.60, 0.86)), white, smoothstep(0.35, 0.85, lit));
  const powderColor = mix(vec3(...underSky(light, 0.62, 0.80, 1.02)), white, smoothstep(0.35, 0.95, lit).mul(0.7));
  const sprayColor = white.mul(0.95).mul(vec3(0.90, 1, 1.06)).mul(lit.mul(0.18).add(0.92));
  const color = mix(mix(mix(mix(dropColor, snowColor, step(0.5, vKind)),
    powderColor, step(1.5, vKind)), sprayColor, step(2.5, vKind)), white.mul(0.95), step(3.5, vKind));
  material.colorNode = mix(color, vec3(light.haze.r, light.haze.g, light.haze.b),
    smoothstep(40, 420, varying(distance)));

  const sprite = texture(uniforms.uSprites.value, uv());
  const shape = mix(sprite.r, sprite.g, step(1.5, vKind));
  const net = texture(uniforms.uSprites.value, uv().mul(vec2(0.55, 1.3)).add(vTurn)).b;
  const torn = mix(float(0.30), float(0.62), vProgress);
  const sprayMask = step(2.5, vKind).mul(float(1).sub(step(3.5, vKind)));
  const tear = mix(float(1), smoothstep(torn.sub(0.10), torn.add(0.10), net.add(shape.mul(0.22))), sprayMask);
  const groundFade = mix(float(1), smoothstep(0, 0.14, varying(high)), step(1.5, vKind));
  // Water in the air is seen against water, and breath against what lies further away. Mixed as light they would be much too dense.
  // Snow and drips over ice are as bright as what lies behind them, which makes no difference.
  const share = markShare(light), speck = new Color(...speckLight(light)).multiplyScalar(0.95), sea = groundLight('water', share);
  const strength = varying(mix(mix(float(1), float(coverStrength(speck, sea.steep, share)), waterMask), float(coverStrength(speck, sea.flat, share)), breath));
  material.opacityNode = mixedCoverNode(shape.mul(varying(opacity)).mul(tear).mul(groundFade), strength);

  return {
    material,
    sync() {
      time.value = uniforms.uTime.value;
      origin.value = uniforms.uWaterOrigin.value;
      pixels.value = Math.max(1, uniforms.uPixels.value);
    },
  };
}
