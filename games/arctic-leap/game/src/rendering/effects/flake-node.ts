import { DoubleSide, Vector2 } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, fract, instanceIndex, max, mix, positionGeometry,
  smoothstep, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { underSky, type LightProfile } from '../light';
import type { EffectUniforms } from './materials';
import type { ComputeSnowfall } from './snowfall-compute';
import { snowLayer } from './snowfall-layers';
import { SNOW_TINT } from './burst-kinds';
import { snowfallGustVelocity } from './snowfall-wind';

/** The eye is set to the distance of the bear; a flake close to it is a soft disc, this wide in metres when it touches the eye. */
const FOCUS = 4.2, BLUR = 0.010;
/** Seconds that the shutter stays open: flakes in a gust are drawn as streaks. */
const SHUTTER = 0.012;

/** The falling snow that `ComputeSnowfall` moves, in three depths and one draw call, without any texture. */
export function flakeNodeMaterial(uniforms: EffectUniforms, light: LightProfile, computed: ComputeSnowfall) {
  const pixels = uniform(uniforms.uPixels.value), time = uniform(uniforms.uTime.value), gust = uniform(new Vector2()), { sun } = light;
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false, alphaTest: 0.004 });
  const { near, far, box, ahead, below } = snowLayer(), own = fract(float(instanceIndex).mul(0.61803)), size = computed.sample.w;
  const center = cameraPosition.add(vec3(cameraViewMatrix.mul(vec4(1, 0, 0, 0)).z.mul(ahead.negate()), below.negate(), cameraViewMatrix.mul(vec4(0, 0, 1, 0)).z.mul(ahead.negate())));
  const off = fract(computed.sample.xyz.sub(center).div(box)).sub(0.5).mul(box), at = center.add(off);
  const edge = vec3(1).sub(smoothstep(vec3(0.38), vec3(0.5), off.abs().div(box)));
  const view = cameraViewMatrix.mul(vec4(at, 1)), distance = view.z.negate();
  const scale = cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y, least = max(distance, 0).mul(2.7).div(max(scale.mul(pixels), 0.0001));
  const soft = size.add(max(float(1).sub(distance.div(FOCUS)), 0).mul(BLUR));
  const wide = max(soft, least);
  // The same light on more of the picture is fainter. Flakes that are thinner than a pixel fade instead of flickering.
  const spread = size.div(soft), thin = soft.div(wide);
  const place = cameraProjectionMatrix.mul(view), across = place.xy.div(max(place.w, 0.0001)).length();
  // Close flakes keep clear of the middle, where the bear, the landing and the fish are.
  const clear = mix(float(1), smoothstep(0.25, 0.85, across), near);
  const strength = edge.x.mul(edge.y).mul(edge.z).mul(smoothstep(0.8, 1.9, distance)).mul(smoothstep(0, 0.3, at.y)).mul(clear)
    .mul(spread.mul(spread)).mul(thin.pow(mix(float(0.75), float(0.5), far))).mul(mix(float(1), float(1), far));
  // Drawn out along its way, and tumbling: seen from its edge a flake is narrow.
  const storm = computed.storm, blown = storm.mul(5).add(1), gusty = storm.mul(2).add(1);
  const fall = vec3(blown.mul(0.45).add(gust.x.mul(gusty)), -0.8, blown.mul(0.18).add(gust.y.mul(gusty))), path = cameraViewMatrix.mul(vec4(fall, 0)).xy, speed = path.length(), along = path.div(max(speed, 0.05));
  const turn = time.mul(own.mul(5).add(2)).add(own.mul(50)), edgeOn = mix(turn.sin().abs().mul(0.4).add(0.6), float(1), far);
  const corner = vec2(positionGeometry.x.mul(wide.add(speed.mul(SHUTTER))), positionGeometry.y.mul(max(wide.mul(edgeOn), least)));
  material.vertexNode = cameraProjectionMatrix.mul(vec4(view.xy.add(along.mul(corner.x)).add(vec2(along.y.negate(), along.x).mul(corner.y)), view.z, view.w));

  // Lit by the sky and the sun; bright against the sun, with a flash when a flat side turns past it.
  const toSun = vec3(sun.direction.x, sun.direction.y, sun.direction.z), through = at.sub(cameraPosition).normalize().dot(toSun).clamp(0, 1).pow(6);
  const flash = smoothstep(0.93, 1, turn.mul(1.7).sin());
  const lit = vec3(sun.color.r, sun.color.g, sun.color.b).mul(vec3(...SNOW_TINT)).mul(flash.mul(1.2).add(through.mul(2)).add(0.66)).add(vec3(...underSky(light, 0.20, 0.28, 0.38)));
  material.colorNode = mix(varying(lit), vec3(light.haze.r, light.haze.g, light.haze.b), smoothstep(30, 420, varying(distance)));
  const p = varying(positionGeometry.xy.mul(2)), bead = float(1).sub(p.dot(p)).clamp(0, 1);
  // Soft to its middle, or it would look like a paper disc.
  material.opacityNode = bead.pow(varying(mix(float(2), float(1.2), far))).mul(varying(strength));

  return {
    material, prepare: computed.prepare,
    sync() {
      pixels.value = Math.max(1, uniforms.uPixels.value);
      time.value = uniforms.uTime.value;
      snowfallGustVelocity(uniforms.uTime.value, gust.value);
    },
  };
}
