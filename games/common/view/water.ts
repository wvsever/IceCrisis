import type { Texture } from 'three';
import { attribute, cameraViewMatrix, Fn, length, mix, modelWorldMatrix, normalViewGeometry, positionGeometry, positionView, positionWorld, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { slopeOf } from '../../ice-race/src/view/noise.ts';
import { seaTime as time, swell } from './swell.ts';

type Vec2 = Node<'vec2'>;
/** Cold open water that mirrors the sky. The plane it is for lies flat, so its height is z. */
export function waterMaterial(noise: Texture): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.16, metalness: 0 }), slopes = slopeOf(noise), cloud = (p: Vec2) => texture(noise, p).r, lean = (p: Vec2) => texture(slopes, p).rg.mul(2).sub(1.004);
  m.positionNode = Fn(() => { const p = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz.toVar(); return positionGeometry.add(vec3(0, 0, swell(p.x, p.y).x)); })();
  m.colorNode = Fn(() => {
    const p = positionWorld.xz, a = cloud(p.mul(0.017).add(time.mul(vec2(0.005, 0.003)))), b = cloud(p.mul(0.06).sub(time.mul(vec2(0.009, 0.012))));
    return vec4(mix(vec3(0.012, 0.05, 0.075), vec3(0.03, 0.12, 0.15), a.mul(0.65).add(b.mul(0.35))), 1);
  })();
  m.roughnessNode = cloud(positionWorld.xz.mul(0.03)).mul(0.16).add(0.12);
  m.normalNode = Fn(() => {
    const p = positionWorld.xz, s = swell(p.x, p.y), near = p.mul(vec2(0.055, 0.083)).sub(time.mul(vec2(0.012, 0.016))), turned = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6)));
    const g = lean(near).mul(0.17).add(lean(turned.mul(0.19).add(time.mul(vec2(-0.024, 0.018)))).mul(0.14)).div(length(positionView).mul(0.013).add(1)).toVar();
    const n = normalViewGeometry, v = cameraViewMatrix.mul(vec4(g.x.add(s.y), 0, g.y.add(s.z), 0)).xyz.toVar();
    return n.sub(v.sub(n.mul(v.dot(n)))).normalize();
  })();
  return m;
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
