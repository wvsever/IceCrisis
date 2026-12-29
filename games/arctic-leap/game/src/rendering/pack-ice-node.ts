import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, dFdx, dFdy, fwidth, mix, positionGeometry, positionWorld, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import { valueNoise2D } from './shaders/noise';

/** The surface of the pack ice for WebGPU, with the same recipe as the shader in `pack-ice`: snow on top, blue broken ice at the sides, dark and wet at the water. */
export function createPackNodeMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.62, flatShading: true });
  const at = positionWorld, look = attribute<'vec2'>('aPack', 'vec2'), tone = varying(look.x), bareness = varying(look.y), height = varying(positionGeometry.y);
  // The lattice noise takes no negative places.
  const noise = (p: Node<'vec2'>) => valueNoise2D(p.add(1000));
  const up = smoothstep(0.45, 0.85, dFdx(at).cross(dFdy(at)).normalize().y.abs()), pixel = fwidth(at.xz).length();
  const broad = noise(at.xz.mul(0.32).add(tone.mul(9)));
  const fine = mix(0.5, noise(at.xz.mul(vec2(1.3, 2.4))), smoothstep(0.3, 1.2, pixel).oneMinus()).toVar();
  // The wind has swept parts of the old floes down to blue ice.
  const bare = smoothstep(0.50, 0.68, broad.mul(0.7).add(fine.mul(0.3)).add(tone.sub(0.5).mul(0.22)));
  // Long drifts across the wind, each with a lit and a shaded side.
  const drift = noise(vec2(at.x.mul(0.9).add(at.z.mul(0.44)).mul(0.28), at.z.mul(0.9).sub(at.x.mul(0.44)).mul(1.1)).add(tone.mul(5)));
  const powder = mix(vec3(0.68, 0.78, 0.88), vec3(0.90, 0.93, 0.96), smoothstep(0.25, 0.65, drift.mul(0.75).add(fine.mul(0.25))));
  const swept = mix(powder, vec3(0.36, 0.62, 0.74), bare.mul(0.7));
  // Near the course the snow is gone: wet, dull ice that is no place to land.
  const top = mix(swept, mix(vec3(0.20, 0.38, 0.48), vec3(0.42, 0.58, 0.66), fine), bareness.mul(0.85));
  const side = mix(vec3(0.30, 0.62, 0.74), vec3(0.76, 0.90, 0.95), height.mul(0.7).add(fine.sub(0.5).mul(0.5)).clamp(0, 1));
  const wet = smoothstep(0.03, fine.mul(0.06).add(0.10), at.y).oneMinus();
  material.colorNode = mix(mix(side, top, up), vec3(0.09, 0.30, 0.38), wet.mul(0.75));
  return material;
}
