import type { Node } from 'three/webgpu';
import { float, mix, smoothstep } from 'three/tsl';

type Scalar = Node<'float'>;
/** AR-04 review coefficients. Amplitude limits are artistic, not measured
 * polar-bear optical constants or a proof of hemispherical conservation. */
export const FIBER_OPTICS = Object.freeze({
  radialEpsilon: 0.0001, radialFade: 0.05, farFade: 0.75,
  reflectionFloor: 0.35, transmissionFloor: 0.45, internalFloor: 0.65,
  dryUnder: 0.024, dryGuard: 0.045, wetMinimum: 0.085, wetMaximum: 0.16,
  secondary: 0.025,
});

/** Scalar witness for normalized view-space directions. tl = T·L, tv = T·V,
 * lv = L·V. Near axial incidence the radial angle is undefined: blend to
 * neutral, not a random glint. Far pixels average directional contrast. */
export function fiberAzimuth(tl: number, tv: number, lv: number, far: number) {
  const c = FIBER_OPTICS, unit = (v: number) => Math.min(1, Math.max(0, v));
  const radial = Math.max(0, 1 - tl * tl) * Math.max(0, 1 - tv * tv);
  const x = unit(radial / c.radialFade);
  const strength = x * x * (3 - 2 * x) * (1 - c.farFade * unit(far));
  const cos = Math.min(1, Math.max(-1, (lv - tl * tv) / Math.sqrt(Math.max(c.radialEpsilon, radial))));
  const same = (cos + 1) * 0.5;
  return {
    reflection: 1 - strength * (1 - c.reflectionFloor) * (1 - same),
    transmission: 1 - strength * (1 - c.transmissionFloor) * same,
    internal: 1 - strength * (1 - c.internalFloor) * (1 - same),
  };
}

/** Same bounded radial agreement in TSL, with no textures, acos, branches,
 * or GPU allocations. Inputs must use normalized directions in one space.
 * This is a reduced angular approximation, not the Marschner azimuthal integral. */
export function fiberAzimuthNode(tl: Scalar, tv: Scalar, lv: Scalar, far: Scalar) {
  const c = FIBER_OPTICS;
  const radial = float(1).sub(tl.mul(tl)).max(0).mul(float(1).sub(tv.mul(tv)).max(0)).toVar();
  const strength = smoothstep(0, c.radialFade, radial).mul(far.clamp(0, 1).mul(c.farFade).oneMinus()).toVar();
  const same = lv.sub(tl.mul(tv)).div(radial.max(c.radialEpsilon).sqrt()).clamp(-1, 1).add(1).mul(0.5).toVar();
  return {
    reflection: mix(1, mix(c.reflectionFloor, 1, same), strength),
    transmission: mix(1, mix(1, c.transmissionFloor, same), strength),
    internal: mix(1, mix(c.internalFloor, 1, same), strength),
  };
}

/** Stable two-population lock proxy. Samples are deterministic unit values from
 * the caller's root sampler; these are artistic relative scales, not measured
 * fibre diameters or biological hair counts. */
export function coatFiber(selection: number, variation: number) {
  if (![selection, variation].every(v => Number.isFinite(v) && v >= 0 && v <= 1))
    throw Error('Invalid coat fibre sample');
  const guard = selection >= 0.82;
  return { guard, lengthScale: guard ? 1.10 + 0.30 * variation : 0.72 + 0.38 * variation };
}

/** Keep the guard class and clump-edge shading in the existing colour byte.
 * Seven bits suffice for the gradual clump envelope; no extra GPU buffer. */
export function packFiberCoverage(edge: number, guard: boolean): number {
  if (!Number.isFinite(edge) || edge < 0 || edge > 1) throw Error('Invalid fibre coverage');
  return Math.round(edge * 127) + (guard ? 128 : 0);
}
