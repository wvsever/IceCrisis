import { Object3D, type Texture, type Vector3 } from 'three';
import { attribute, cameraPosition, cameraViewMatrix, dot, Fn, length, max, mix, modelWorldMatrix, normalize, positionGeometry, positionWorld, pow, reflector, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { shownOf } from '../../ice-race/src/view/film.ts';
import { clouds } from '../../ice-race/src/view/frozen.ts';
import { hazed } from './finish.ts';
import { seaTime as time, swell } from './swell.ts';

type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type F = Node<'float'>;
/** How finely the mirror image is drawn, as a part of the screen on each side. Wind breaks it up anyway. */
const MIRROR = 0.5;
/** 0 to 1: how rough the sea is and how little sun gets through. */
export const weather = uniform(0);
/**
 * Cold open water that mirrors everything around it. The plane it is for lies flat, so its height is z. `mirror` has to be in the scene.
 * How much it mirrors is worked out for a sea with waves, which stays darker at the horizon than a flat one.
 */
export function openWater(sun: Vector3): { material: MeshBasicNodeMaterial; mirror: Object3D; /** 0 to 1. */ detail(k: number): void } {
  const m = new MeshBasicNodeMaterial({ fog: false }), map = clouds(), lean = (p: Vec2) => texture(map, p).rg.mul(2).sub(1.004), cloud = (p: Vec2) => texture(map, p).b;
  const image = reflector({ resolutionScale: MIRROR, bounces: false, generateMipmaps: true }); image.target.rotation.x = -Math.PI / 2;
  m.positionNode = Fn(() => { const p = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz.toVar(); return positionGeometry.add(vec3(0, 0, swell(p.x, p.y).x)); })();
  m.colorNode = Fn(() => {
    const p = positionWorld.xz.toVar(), turned = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6))).toVar(), s = swell(p.x, p.y), eye = cameraPosition.sub(positionWorld).toVar(), far = length(eye).toVar(), v = eye.div(far).toVar();
    const rough = (weather as unknown as F).mul(0.9).add(0.75), gust = smoothstep(0.35, 0.62, cloud(p.mul(0.006).add(time.mul(0.0012)))).mul(0.6).add(0.55);
    // Three sizes of ripples that run in different directions. The fine ones melt together with distance.
    const g = lean(p.mul(vec2(0.031, 0.047)).sub(time.mul(vec2(0.011, 0.015)))).mul(0.13)
      .add(lean(turned.mul(vec2(0.11, 0.17)).add(time.mul(vec2(-0.03, 0.022)))).mul(0.17).div(far.mul(0.006).add(1)))
      .add(lean(p.mul(vec2(0.43, 0.31)).add(time.mul(vec2(0.05, -0.062)))).mul(0.17).div(far.mul(0.03).add(1))).mul(rough).mul(gust).add(vec2(s.y, s.z)).toVar();
    const n = normalize(vec3(g.x.negate(), 1, g.y.negate())).toVar(), level = max(dot(n, v), 0.02), fresnel = pow(level.oneMinus(), 3.9).mul(0.62).add(0.02).toVar();
    // A slope turns what it mirrors by twice as much, near or far, and more upwards than sideways.
    const tilt = cameraViewMatrix.mul(vec4(g.x.negate(), 0, g.y.negate(), 0)).xyz, seen = image.uvNode!.add(vec2(tilt.x.mul(0.22), max(tilt.y.add(tilt.z.mul(0.35)), -0.1).mul(0.6))) as Vec2;
    const picture = (image.sample(seen.clamp(0.002, 0.998)) as unknown as { level(n: Node): Node<'vec4'> }).level(far.mul(0.02).clamp(0, 2.4)).rgb as Vec3;
    const body = mix(vec3(0.006, 0.034, 0.05), vec3(0.02, 0.085, 0.1), cloud(p.mul(0.013).add(time.mul(0.002))).mul(0.7).add(level.mul(0.3))).mul((weather as unknown as F).mul(-0.45).add(1));
    const half = normalize(v.add(vec3(sun.x, sun.y, sun.z))), glint = pow(max(dot(n, half), 0), far.mul(-0.6).add(420).max(110)).mul(5).mul((weather as unknown as F).mul(1.5).oneMinus().max(0));
    // White horses, only when it blows.
    const foam = smoothstep(0.58, 0.82, cloud(turned.mul(vec2(0.09, 0.035)).add(time.mul(vec2(-0.02, 0.004)))).add(cloud(p.mul(0.7)).sub(0.5).mul(0.35)).add((weather as unknown as F).mul(0.16)).sub(0.07)).mul(smoothstep(0.25, 0.7, weather)).mul(0.6);
    return vec4(hazed(mix(mix(shownOf(body.add(vec3(1, 0.86, 0.66).mul(glint)) as Vec3), picture, fresnel), vec3(0.74, 0.81, 0.86), foam) as Vec3), 1);
  })();
  return { material: m, mirror: image.target, detail(k) { image.reflector.resolutionScale = MIRROR * k; } };
}
/** The water right beside the ice: turquoise from the ice below, with foam that laps at the edge. `rim` is 1 at the ice and 0 where it ends. */
export function rimMaterial(noise: Texture): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), rim = attribute('rim', 'float') as unknown as Node<'float'>;
  m.positionNode = Fn(() => { const p = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz.toVar(); return positionGeometry.add(vec3(0, swell(p.x, p.y).x, 0)); })();
  m.colorNode = Fn(() => {
    const p = positionWorld.xz, fine = texture(noise, p.mul(0.3).add(time.mul(vec2(0.012, -0.009)))).r, wide = texture(noise, p.mul(0.07)).r, lap = time.mul(0.9).add(wide.mul(14)).sin().mul(0.12);
    const foam = smoothstep(0.62, 1.05, rim.mul(0.85).add(fine.sub(0.5).mul(0.9)).add(lap)).mul(smoothstep(0, 0.45, rim));
    return vec4(mix(vec3(0.05, 0.3, 0.36), vec3(0.72, 0.82, 0.87), foam), rim.mul(rim).mul(0.6).add(foam.mul(0.45)).clamp(0, 0.8));
  })();
  return m;
}
