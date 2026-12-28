import type { Node } from 'three/webgpu';
import { vec2 } from 'three/tsl';
import { SWELL_COMPONENTS, SWELL_FADE } from './water-surface';

/** Shared world-space cosmetic wave field. GPU-04 and GPU-07 use the same
 * spectrum, clock and radial attenuation; simulation water stays at zero.
 */
export function oceanSwellNode(point: Node<'vec2'>, time: Node<'float'>) {
  const waves = SWELL_COMPONENTS.map(({ kx, kz, omega, amplitude }) => {
    const phase = point.dot(vec2(kx, kz)).sub(time.mul(omega)).toVar();
    const gradient = phase.cos().mul(amplitude).toVar();
    return { height: phase.sin().mul(amplitude), sx: gradient.mul(kx), sz: gradient.mul(kz) };
  });
  return {
    height: waves.map(w => w.height).reduce((a, b) => a.add(b)),
    slope: vec2(waves.map(w => w.sx).reduce((a, b) => a.add(b)),
      waves.map(w => w.sz).reduce((a, b) => a.add(b))),
  };
}

/** Matches waterSurfaceAt; suitable for FoamSurfaceNode in GPU-07. */
export function oceanSurfaceHeightNode(point: Node<'vec2'>, time: Node<'float'>, origin: Node<'vec2'>) {
  return oceanSwellNode(point, time).height.mul(point.sub(origin).length().mul(-SWELL_FADE).exp());
}
