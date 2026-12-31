import type { Node } from 'three/webgpu';
import { smoothstep, vec2, vec3 } from 'three/tsl';
import { auroraNode, auroraSteps } from './aurora-node';
import type { LightProfile } from './light';
import { latticeHash2D } from '../../../../../arctic-engine/tsl/value-noise.ts';

export interface NodeNightOptions {
  /** Explicit shared gameplay seconds. Never use an implicit render clock. */
  readonly time: Node<'float'>;
  readonly strength: Node<'float'>;
  /** Fine celestial detail is excluded from the environment bake. */
  readonly display: boolean;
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

/** The northern lights and the stars of the night, before any cloud: the caller applies cloud transmission to the whole
 * term. The curtains are those of the WebGL sky, in as many steps; the light on the ice takes the fewest and no stars. */
export function nodeNightRadiance(d: Node<'vec3'>, sunAlignment: Node<'float'>,
  night: NonNullable<LightProfile['night']>, detail: number, options: NodeNightOptions) {
  const aurora = auroraNode(d, options.time, night.aurora, auroraSteps(detail, options.display));
  const stars = options.display ? starRadiance(d, d.y.max(0), sunAlignment, night.stars) : vec3(0, 0, 0);
  return aurora.add(stars).mul(options.strength.clamp(0, 1));
}
