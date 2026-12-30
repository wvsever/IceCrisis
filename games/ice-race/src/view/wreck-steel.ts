/** Cold, weathered riveted steel for the stranded steamer. The local-space pattern moves with the hull. */
import type { Texture } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, fract, max, mix, normalWorldGeometry, positionLocal, smoothstep, texture, vec2, vec3 } from 'three/tsl';

export function wreckSteel(noise: Texture) {
  const m = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0.08 });
  m.name = 'weathered riveted hull';
  const p = positionLocal.toVarying();
  const broad = texture(noise, p.zy.mul(vec2(0.055, 0.09))).r.toVar();
  const streak = texture(noise, p.zy.mul(vec2(0.37, 0.045))).r.toVar();
  const fine = texture(noise, p.zy.mul(vec2(0.6, 0.65))).r.toVar();
  // Oxide scales and runoff rather than the crystalline cracks of the ice material.
  const oxide = smoothstep(0.34, 0.72, broad.mul(0.55).add(streak.mul(0.45)));
  const steel = mix(vec3(0.075, 0.044, 0.033), vec3(0.30, 0.095, 0.035), oxide).mul(fine.mul(0.3).add(0.85));
  // Offset the vertical joints in alternating courses. Thin, subdued seams remain legible at race distance.
  const course = p.y.div(1.05), joint = fract(p.z.div(3.2).add(course.floor().mul(0.5)));
  const horizontal = smoothstep(0.46, 0.495, abs(fract(course).sub(0.5)));
  const vertical = smoothstep(0.477, 0.498, abs(joint.sub(0.5)));
  const seams = max(horizontal, vertical);
  const oldWaterline = smoothstep(0.95, 1.35, p.y).mul(smoothstep(1.55, 1.95, p.y).oneMinus());
  const weathered = steel.mul(seams.mul(0.33).oneMinus()).mul(oldWaterline.mul(0.25).oneMinus());
  const snow = smoothstep(0.6, 0.88, normalWorldGeometry.y).mul(smoothstep(0.43, 0.73, broad)).mul(0.86);
  m.colorNode = mix(weathered, vec3(0.76, 0.82, 0.86), snow);
  m.roughnessNode = mix(oxide.mul(0.16).add(0.72), 0.94, snow);
  return m;
}
