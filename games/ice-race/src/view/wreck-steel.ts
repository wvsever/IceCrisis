/** Cold, weathered plated steel for the stranded steamer. The local-space pattern moves with the hull. */
import type { Texture } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, fract, max, mix, normalWorldGeometry, positionLocal, smoothstep, texture, vec2, vec3 } from 'three/tsl';

export function wreckSteel(noise: Texture) {
  const m = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0.08 });
  m.name = 'weathered plated hull';
  const p = positionLocal.toVarying();
  const broad = texture(noise, p.zy.mul(vec2(0.055, 0.09))).r.toVar();
  const streak = texture(noise, p.zy.mul(vec2(0.62, 0.05))).r.toVar();
  const fine = texture(noise, p.zy.mul(vec2(0.6, 0.65))).r.toVar();
  // Old black paint that comes off in patches, most of all low on the hull; the bare plates are rust.
  const low = smoothstep(0.8, 4.6, p.y).oneMinus();
  const oxide = smoothstep(0.42, 0.56, broad.mul(0.3).add(streak.mul(0.32)).add(fine.mul(0.38)).add(low.mul(0.1)).sub(0.02));
  const steel = mix(vec3(0.036, 0.038, 0.04).mul(streak.add(0.6)), mix(vec3(0.05, 0.028, 0.021), vec3(0.135, 0.057, 0.029), fine.mul(0.6).add(streak.mul(0.4))), oxide);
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
