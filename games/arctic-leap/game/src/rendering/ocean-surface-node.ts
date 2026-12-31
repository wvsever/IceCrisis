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

/** Product-rule gradient of the displaced surface, not the unfaded spectrum.
 * At the radial origin the attenuation has a cusp: choose the zero radial
 * contribution there and bound the denominator within 0.1 mm, matching the
 * existing GPU-04 material convention. No authoritative height changes.
 */
export function oceanFadedSwellNode(point: Node<'vec2'>, time: Node<'float'>, origin: Node<'vec2'>) {
  const swell = oceanSwellNode(point, time);
  const offset = point.sub(origin).toVar();
  const radius = offset.length().toVar();
  const fade = radius.mul(-SWELL_FADE).exp().toVar();
  return {
    height: swell.height.mul(fade),
    slope: swell.slope.sub(offset.div(radius.max(0.0001)).mul(swell.height.mul(SWELL_FADE))).mul(fade),
  };
}
