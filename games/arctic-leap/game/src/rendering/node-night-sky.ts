import type { Node } from 'three/webgpu';
import { float, mix, smoothstep, vec2, vec3 } from 'three/tsl';
import type { LightProfile } from './light';
import { latticeHash2D, valueNoise2D } from './shaders/noise';

export interface NodeNightOptions {
  /** Explicit shared gameplay seconds. Never use an implicit render clock. */
  readonly time: Node<'float'>;
  readonly strength: Node<'float'>;
  /** Fine celestial detail is excluded from the environment bake. */
  readonly display: boolean;
}

export function nightCurtainLayers(detail: number, display: boolean): number {
  if (!display) return 1;
  return Number.isFinite(detail) ? Math.min(3, Math.max(1, Math.floor(detail / 2))) : 1;
}

/** Direction-anchored stars. A smooth horizon mask avoids projection singularities.
 * One sparse lattice layer with a soft footprint, not a texture or separate pass. */
function starRadiance(d: Node<'vec3'>, h: Node<'float'>, sunAlignment: Node<'float'>, brightness: number) {
  const p = d.xz.div(h.add(0.25)).mul(28);
  const cell = p.floor();
  const offset = vec2(latticeHash2D(cell.add(vec2(7, 11))), latticeHash2D(cell.add(vec2(19, 3)))).mul(0.54).add(0.23);
  const radius = p.fract().sub(offset).length();
  const power = smoothstep(0.78, 0.98, latticeHash2D(cell)).pow(3);
  const star = smoothstep(0.035, 0.13, radius).oneMinus().mul(power);
  return vec3(0.86, 0.93, 1).mul(star).mul(brightness)
    .mul(smoothstep(0.06, 0.28, h)).mul(smoothstep(0.98, 0.9995, sunAlignment).oneMinus());
}

/** Bounded emissive sheet approximation, with direction-space coordinates and
 * slow game-time advection. No claim of volumetric ray-march or legacy parity.
 * Cloud transmission is applied by the caller to the complete celestial term. */
export function nodeNightRadiance(d: Node<'vec3'>, sunAlignment: Node<'float'>,
  night: NonNullable<LightProfile['night']>, detail: number, options: NodeNightOptions) {
  const h = d.y.max(0);
  const p = d.xz.div(h.add(0.16));
  const layers = nightCurtainLayers(detail, options.display);
  let curtains: Node<'vec3'> = vec3(0, 0, 0);
  for (let i = 0; i < layers; i++) {
    const q = p.mul(1 + i * 0.29).add(vec2(i * 3.7, i * 1.8));
    const drift = options.time.mul(0.018 + i * 0.003);
    const fold = valueNoise2D(vec2(q.x.mul(0.7).add(drift), q.y.mul(0.25).add(i * 4.3))).sub(0.5).mul(1.7);
    const across = q.y.add(fold).add(q.x.mul(3.2).add(drift).sin().mul(0.16));
    const edge = across.div(1.9).fract().sub(0.5).abs().mul(1.9);
    const sheet = edge.mul(options.display ? -9 : -4).exp();
    const patch = smoothstep(0.28, 0.78, valueNoise2D(vec2(q.x.mul(0.65).sub(drift), q.y.mul(0.4).add(13))));
    const height = smoothstep(0.09, 0.24, h).mul(smoothstep(0.52, 0.94, h).oneMinus());
    const tint = mix(vec3(0.10, 0.94, 0.40), vec3(0.42, 0.19, 0.67), smoothstep(0.25, 0.80, h));
    curtains = curtains.add(tint.mul(sheet).mul(patch).mul(height));
  }
  const aurora = curtains.mul(night.aurora * 1.4 / layers);
  const stars = options.display ? starRadiance(d, h, sunAlignment, night.stars) : vec3(0, 0, 0);
  return aurora.add(stars).mul(options.strength.clamp(0, 1));
}
