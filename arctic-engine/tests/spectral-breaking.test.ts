import { expect, test } from 'vitest';
import { spectralFoamRate, SPECTRAL_FOAM } from '../water/spectral-breaking.ts';
import { createOceanSpectrum, OCEAN_BANDS, referenceOceanSample, SEA_STATES, SPECTRAL_GRID } from '../water/ocean-spectrum.ts';

test('spectral foam requires positive steep crests, open water and available capacity', () => {
  expect(spectralFoamRate(-0.02,0.2,3,1,1)).toBe(0);
  expect(spectralFoamRate(0.02,0,3,1,1)).toBe(0);
  expect(spectralFoamRate(0.02,0.2,0,0,1)).toBe(0);
  expect(spectralFoamRate(0.02,0.2,0,1,0)).toBe(0);
  expect(spectralFoamRate(0.02,0.2,0,1,1)).toBeCloseTo(SPECTRAL_FOAM.rate);
  expect(spectralFoamRate(0.02,0.2,0,0.5,0.5)).toBeCloseTo(SPECTRAL_FOAM.rate/4);
  expect(spectralFoamRate(0.02,0.009,0.1,1,1)).toBeGreaterThan(spectralFoamRate(0.02,0.009,3,1,1));
  expect(() => spectralFoamRate(NaN,0.1,1,1,1)).toThrow();
});

test('seeded short-band samples have bounded, greater rough-water foam propensity', () => {
  const band=OCEAN_BANDS[1], n=SPECTRAL_GRID;
  const evaluate=(state: 'calm'|'rough') => {
    const modes=createOceanSpectrum(42,{...SEA_STATES[state],crestBound:SEA_STATES[state].crestBound*band.share},band);
    const at=(x:number,z:number)=>referenceOceanSample(modes,2,(x+n)%n,(z+n)%n)[0];
    let sum=0;
    for(let z=0;z<n;z+=4) for(let x=0;x<n;x+=4) {
      const slope=Math.hypot(at(x+1,z)-at(x-1,z),at(x,z+1)-at(x,z-1))*n/(2*band.patchMetres);
      const rate=spectralFoamRate(at(x,z),slope,3,1,1);
      expect(rate).toBeGreaterThanOrEqual(0);
      expect(rate).toBeLessThanOrEqual(SPECTRAL_FOAM.rate);
      sum+=rate;
    }
    return sum;
  };
  expect(evaluate('rough')).toBeGreaterThan(evaluate('calm'));
});
