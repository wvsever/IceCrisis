import { SPECTRAL_GRID as N, SPECTRAL_PATCH_METRES } from '../../../../../arctic-engine/water/ocean-spectrum.ts';

/** CPU reference for qualification only; signed world-space normal and height.
 * Layout: row-major Z then X; source stride two (complex inverse FFT),
 * output stride four (Nx, Ny, Nz, height in metres). Grid is periodic.
 */
export function referenceSurfaceTexel(field: Float32Array, x: number, z: number) {
  if (field.length !== N*N*2 || !Number.isInteger(x) || !Number.isInteger(z) || x<0 || x>=N || z<0 || z>=N)
    throw new RangeError('Invalid surface grid sample');
  const at = (i: number,j: number) => field[2*(((j+N)%N)*N+(i+N)%N)]!;
  const height = at(x,z);
  const dx = (at(x+1,z)-at(x-1,z))/(2*SPECTRAL_PATCH_METRES/N);
  const dz = (at(x,z+1)-at(x,z-1))/(2*SPECTRAL_PATCH_METRES/N);
  if (![height,dx,dz].every(Number.isFinite)) throw new RangeError('Nonfinite surface sample');
  const length = Math.hypot(dx,1,dz);
  return [-dx/length,1/length,-dz/length,height] as const;
}
