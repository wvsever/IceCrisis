import { DoubleSide, type Vector4 } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  attribute, cameraProjectionMatrix, cameraViewMatrix, float, max, mix, positionGeometry,
  smoothstep, step, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { DAYLIGHT, type LightProfile } from '../light';
import type { EffectUniforms } from './materials';
import { EFFECT_ORIGIN_ATTRIBUTE } from './pool';

/**
 * GPU-07: port of the pooled floe-local paw prints. Floe transforms are
 * authoritative presentation inputs, never a new collision or motion model.
 * One uniform per floe avoids dynamic uniform-array indexing on node backends.
 */
export function printNodeMaterial(uniforms: EffectUniforms, floes: readonly Vector4[], light: LightProfile = DAYLIGHT) {
  if (!floes.length) throw new RangeError('footprint pass requires at least one floe');
  const time = uniform(uniforms.uTime.value);
  const transforms = floes.map(pose => uniform(pose.clone()));
  const material = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, fog: false, alphaTest: 0.004,
  });
  const from = attribute(EFFECT_ORIGIN_ATTRIBUTE, 'vec4'), go = attribute('go', 'vec4'), look = attribute('look', 'vec4');
  const elapsed = time.sub(from.w);
  const active = step(0, elapsed).mul(float(1).sub(step(go.w, elapsed))).mul(step(0.0001, go.w));
  const validFloe = step(-0.5, go.x).mul(float(1).sub(step(floes.length - 0.5, go.x)));
  const age = elapsed.clamp(0, max(go.w, 0));
  const progress = age.div(max(go.w, 0.0001)).clamp(0, 1);
  // One-hot selection over the course's fixed transforms; invalid slots have
  // zero opacity and never index outside a GPU buffer.
  const floe = transforms.map((pose, i) => pose.mul(
    step(i - 0.5, go.x).mul(float(1).sub(step(i + 0.5, go.x))),
  )).reduce((a, b) => a.add(b));
  const c = go.z.cos(), s = go.z.sin();
  const corner = positionGeometry.xy.mul(vec2(look.y, go.y));
  const turned = vec2(corner.x.mul(c).add(corner.y.mul(s)), corner.y.mul(c).sub(corner.x.mul(s)));
  const local = from.xz.add(turned);
  const world = floe.xy.add(vec2(local.x.mul(floe.z).add(local.y.mul(floe.w)),
    local.y.mul(floe.z).sub(local.x.mul(floe.w))));
  const view = cameraViewMatrix.mul(vec4(world.x, from.y, world.y, 1));
  const distance = view.z.negate();
  // Same depth-only offset as the legacy perspective pass, preserving the
  // projected outline and guarding a zero/behind-camera clip denominator.
  const projected = cameraProjectionMatrix.mul(view);
  const nearer = cameraProjectionMatrix.mul(vec4(view.xyz.mul(float(1).sub(float(0.07).div(max(distance, 0.5)))), 1));
  const bias = nearer.z.div(max(nearer.w, 0.0001)).mul(projected.w);
  material.vertexNode = vec4(projected.x, projected.y, mix(projected.z, bias, step(0.0001, nearer.w)), projected.w);

  const sun = vec2(light.sun.direction.x, light.sun.direction.z);
  const across = vec2(c.mul(floe.z).sub(s.mul(floe.w)), s.negate().mul(floe.z).sub(c.mul(floe.w)));
  const forward = vec2(s.mul(floe.z).add(c.mul(floe.w)), c.mul(floe.z).sub(s.mul(floe.w)));
  const vSun = varying(vec2(sun.dot(across).mul(look.z), sun.dot(forward)));
  const coords = varying(vec2(positionGeometry.x.mul(look.z), positionGeometry.y).add(0.5));
  const deep = texture(uniforms.uSprites.value, coords).a;
  const slope = texture(uniforms.uSprites.value, coords.sub(vSun.mul(0.08))).a
    .sub(texture(uniforms.uSprites.value, coords.add(vSun.mul(0.08))).a);
  const shade = deep.mul(0.62).sub(slope.mul(0.8)).clamp(0, 1);
  const lit = slope.mul(1.1).sub(deep.mul(0.25)).clamp(0, 1);
  const total = shade.add(lit);
  const fade = active.mul(validFloe).mul(look.x).mul(float(1).sub(smoothstep(0.45, 1, progress)))
    .mul(smoothstep(0, 0.1, age));
  material.opacityNode = total.clamp(0, 1).mul(varying(fade));
  const white = vec3(light.sun.color.r, light.sun.color.g, light.sun.color.b).mul(0.5).add(vec3(0.20, 0.28, 0.38));
  const color = mix(vec3(0.26, 0.43, 0.70), white.mul(1.12), lit.div(max(total, 0.001)));
  material.colorNode = mix(color, vec3(light.haze.r, light.haze.g, light.haze.b),
    smoothstep(40, 420, varying(distance)));

  return {
    material,
    sync() {
      time.value = uniforms.uTime.value;
      for (let i = 0; i < transforms.length; i++) transforms[i]!.value.copy(floes[i]!);
    },
  };
}
