import type { Node } from 'three/webgpu';
import { length, smoothstep } from 'three/tsl';

/** Artistic whitecap onset for the bounded decorative short-band field.
 * Its slopes are much smaller than a physically breaking open-ocean crest.
 * Never use these thresholds as a hydrodynamic breaking criterion. */
export const SPECTRAL_FOAM = {
  slope: [0.008, 0.018] as const,
  crest: [0.0015, 0.005] as const,
  coastMetres: 0.6,
  coastGain: 0.65,
  rate: 1.8,
};
const saturate = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = saturate((x-a)/(b-a)); return t*t*(3-2*t);
};
/** Foam source per second, before the existing LiveWater transport and decay.
 * Open-water coverage and remaining capacity are independent bounded masks. */
export function spectralFoamRate(crest: number, slope: number, coastDistance: number, open: number, room: number): number {
  if (![crest,slope,coastDistance,open,room].every(Number.isFinite)) throw new RangeError('Invalid spectral foam input');
  const p = SPECTRAL_FOAM;
  const shore = 1 + p.coastGain * (1-smooth(0,p.coastMetres,Math.abs(coastDistance)));
  return p.rate * smooth(...p.crest,crest) * smooth(...p.slope,slope*shore) * saturate(open) * saturate(room);
}

/** Packed field: signed normal XYZ and height W, sampled directly on GPU. */
export function spectralFoamRateNode(field: Node<'vec4'>, coastDistance: Node<'float'>, open: Node<'float'>, room: Node<'float'>) {
  const p = SPECTRAL_FOAM;
  const slope = length(field.xz).div(field.y.max(0.0001));
  const shore = smoothstep(0,p.coastMetres,coastDistance.abs()).oneMinus().mul(p.coastGain).add(1);
  return smoothstep(...p.crest,field.w).mul(smoothstep(...p.slope,slope.mul(shore)))
    .mul(open.clamp(0,1)).mul(room.clamp(0,1)).mul(p.rate);
}
