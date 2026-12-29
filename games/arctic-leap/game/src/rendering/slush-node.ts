import { DoubleSide } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cameraPosition, float, max, mix, positionWorld, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { DAYLIGHT, type LightProfile } from './light';

const hash = (p: Node<'vec2'>) => p.dot(vec2(127.1, 311.7)).sin().mul(43758.5453).fract();
const noise = (p: Node<'vec2'>) => {
  const i = p.floor(), f = p.fract();
  const u = f.mul(f).mul(vec2(3, 3).sub(f.mul(2)));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), u.x),
    mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), u.x), u.y);
};

/** Material for the existing near-iceberg aOut ring, not moving-floe foam.
 * Same game-time source and fixed waterline geometry; transparent and without
 * depth writes. No change to ocean height, collision, reflection exclusions,
 * new textures, or simulation. Night fill comes from the current profile. */
export function createSlushNodeMaterial(light: LightProfile = DAYLIGHT) {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false });
  const time = uniform(0), out = attribute('aOut', 'float').clamp(0, 1);
  const p = positionWorld.xz;
  const wash = time.mul(0.9).add(p.x.mul(0.35)).add(p.y.mul(0.27)).sin().mul(0.10);
  const pattern = noise(p.mul(0.9).add(time.mul(0.03))).mul(0.5)
    .add(noise(p.mul(2.3).sub(time.mul(0.05))).mul(0.3)).add(noise(p.mul(5.1)).mul(0.2));
  const edge = noise(p.mul(0.22)).mul(0.5).add(0.25);
  const foam = smoothstep(0.30, 0.62, pattern.add(0.55).sub(out.add(wash).div(edge)))
    .mul(smoothstep(0, 0.06, out.oneMinus()));
  const glow = out.oneMinus().pow(2).mul(0.55);
  const distance = cameraPosition.sub(positionWorld).length();
  const haze = float(1).sub(distance.div(230).pow(1.6).negate().exp());
  const fill = light.night?.fill ?? [1, 1, 1];
  const body = mix(vec3(0.05, 0.30, 0.36), vec3(0.78, 0.86, 0.90), foam).mul(vec3(fill[0], fill[1], fill[2]));
  material.colorNode = mix(body, vec3(light.haze.r, light.haze.g, light.haze.b), haze);
  material.opacityNode = max(foam.mul(0.85), glow);
  return { material, setTime(seconds: number) { time.value = seconds; } };
}
