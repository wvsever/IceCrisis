import { expect, test } from 'vitest';
import { SPECTRAL_GRID as N, SPECTRAL_PATCH_METRES } from '../../../../arctic-engine/water/ocean-spectrum.ts';
import { referenceSurfaceTexel } from '../src/rendering/ocean-surface-map';

test('a constant height produces an upright normal and preserves signed displacement', () => {
  const field=new Float32Array(N*N*2);
  for(let i=0;i<field.length;i+=2) field[i]=-0.0625;
  for(const [x,z] of [[0,0],[N-1,N-1],[4,9]] as const) {
    const [nx,ny,nz,h]=referenceSurfaceTexel(field,x,z);
    expect(Math.abs(nx)).toBe(0);
    expect(ny).toBe(1);
    expect(Math.abs(nz)).toBe(0);
    expect(h).toBe(-0.0625);
  }
  expect(()=>referenceSurfaceTexel(field,N,0)).toThrow();
  expect(()=>referenceSurfaceTexel(new Float32Array(2),0,0)).toThrow();
  field[0]=NaN;
  expect(()=>referenceSurfaceTexel(field,0,0)).toThrow();
});

test('central differences follow world-space axes and wrap both seams for a periodic sine field', () => {
  const field=new Float32Array(N*N*2), step=2*Math.PI/N;
  const amplitudeX=0.07, amplitudeZ=0.025, spacing=SPECTRAL_PATCH_METRES/N;
  for(let z=0;z<N;z++) for(let x=0;x<N;x++)
    field[2*(z*N+x)]=amplitudeX*Math.sin(step*x)+amplitudeZ*Math.sin(2*step*z);
  for(let z=0;z<N;z++) for(let x=0;x<N;x++) {
    const dx=amplitudeX*Math.cos(step*x)*Math.sin(step)/spacing;
    const dz=amplitudeZ*Math.cos(2*step*z)*Math.sin(2*step)/spacing;
    const length=Math.hypot(dx,1,dz), texel=referenceSurfaceTexel(field,x,z);
    expect(texel[0]).toBeCloseTo(-dx/length,7);
    expect(texel[1]).toBeCloseTo(1/length,7);
    expect(texel[2]).toBeCloseTo(-dz/length,7);
    expect(texel[3]).toBe(field[2*(z*N+x)]);
  }
});
