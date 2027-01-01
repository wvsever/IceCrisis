import { expect, test } from 'vitest';
import { blendOceanCoefficients, createOceanSpectrum, OCEAN_BANDS, referenceOceanSample, SEA_STATES, SPECTRAL_GRID, spectralBandContains, spectrumWeight } from '../water/ocean-spectrum.ts';

test('seeded wind spectra are repeatable, finite and omit DC and Nyquist axes', () => {
  const n = SPECTRAL_GRID, a = createOceanSpectrum(42, 'rough');
  expect(a).toEqual(createOceanSpectrum(42, 'rough'));
  expect(a).not.toEqual(createOceanSpectrum(43, 'rough'));
  expect(a).not.toEqual(createOceanSpectrum(42, 'calm'));
  expect(Array.from(a).every(Number.isFinite)).toBe(true);
  for (let z=0;z<n;z++) for(let x=0;x<n;x++) if ((x===0&&z===0)||x===n/2||z===n/2)
    expect(Array.from(a.slice((z*n+x)*4,(z*n+x)*4+4))).toEqual([0,0,0,0]);
  expect(() => createOceanSpectrum(-1, 'rough')).toThrow();
});

test('directional wind envelope and deep-water dispersion are physically motivated', () => {
  expect(spectrumWeight(0, 1, 12, 0)).toBeGreaterThan(spectrumWeight(1, 0, 12, 0));
  expect(spectrumWeight(0, 1, 12, 0)).toBeGreaterThan(spectrumWeight(0, -1, 12, 0));
  expect(spectrumWeight(0, 0.2, 12, 0)).toBeGreaterThan(spectrumWeight(0, 0.2, 3, 0));
  const a = createOceanSpectrum(42, 'rough');
  expect(a[6]! ** 2).toBeCloseTo(9.81 * 2 * Math.PI / 32, 5);
});

test('real inverse field is bounded, time-dependent and replayable for both sea states', () => {
  for (const state of ['calm', 'rough'] as const) {
    const modes = createOceanSpectrum(42, state);
    let absoluteSum = 0;
    for (let i=0;i<modes.length;i+=4) absoluteSum += Math.hypot(modes[i]!, modes[i+1]!);
    expect(2*absoluteSum/SPECTRAL_GRID**2).toBeLessThan(SEA_STATES[state].crestBound);
    const first = referenceOceanSample(modes, 0, 3, 7);
    expect(referenceOceanSample(modes, 2, 3, 7)[0]).not.toBeCloseTo(first[0], 7);
    expect(referenceOceanSample(modes, 0, 3, 7)).toEqual(first);
    for(const t of [0,2,12.5]) for(const x of [0,3,17,31]) for(const z of [0,7,31]) {
      const [re, im] = referenceOceanSample(modes,t,x,z);
      expect(Math.abs(re)).toBeLessThan(SEA_STATES[state].crestBound);
      expect(Math.abs(im)).toBeLessThan(1e-10);
    }
  }
});

test('two disjoint wavelength bands use their own dispersion and a shared crest cap', () => {
  const n = SPECTRAL_GRID;
  let bound = 0;
  for (const band of OCEAN_BANDS) {
    const modes = createOceanSpectrum(42, { ...SEA_STATES.rough, crestBound: SEA_STATES.rough.crestBound * band.share }, band);
    let sum = 0;
    for (let z=0;z<n;z++) for (let x=0;x<n;x++) {
      const i = (z*n+x)*4, amplitude = Math.hypot(modes[i]!, modes[i+1]!);
      if (amplitude === 0) continue;
      const k = Math.hypot((x<n/2?x:x-n)*2*Math.PI/band.patchMetres, (z<n/2?z:z-n)*2*Math.PI/band.patchMetres);
      expect(spectralBandContains(band, 2*Math.PI/k)).toBe(true);
      expect(modes[i+2]!**2).toBeCloseTo(9.81*k, 3);
      sum += amplitude;
    }
    expect(sum).toBeGreaterThan(0);
    bound += 2*sum/n**2;
  }
  expect(bound).toBeLessThan(SEA_STATES.rough.crestBound);
  expect(spectralBandContains(OCEAN_BANDS[0],4)).toBe(true);
  expect(spectralBandContains(OCEAN_BANDS[1],4)).toBe(false);
});
test('wind transition blends coefficients without changing mode frequencies', () => {
  const band=OCEAN_BANDS[0], n=SPECTRAL_GRID;
  const a=createOceanSpectrum(42,{windSpeed:3,heading:0,crestBound:0.035},band);
  const b=createOceanSpectrum(42,{windSpeed:22,heading:2,crestBound:0.13},band);
  const mid=blendOceanCoefficients(a,b,0.5);
  expect(blendOceanCoefficients(a,b,0)).toEqual(a);
  expect(blendOceanCoefficients(a,b,1)).toEqual(b);
  expect(mid).not.toEqual(a); expect(mid).not.toEqual(b);
  let sum=0;
  for(let i=0;i<mid.length;i+=4) {
    expect(mid[i+2]).toBe(a[i+2]); expect(mid[i+2]).toBe(b[i+2]);
    sum+=Math.hypot(mid[i]!,mid[i+1]!);
  }
  expect(2*sum/n**2).toBeLessThan((0.035+0.13)/2);
  const [re,im]=referenceOceanSample(mid,3,7,9);
  expect(Number.isFinite(re)).toBe(true); expect(Math.abs(im)).toBeLessThan(1e-10);
  expect(()=>createOceanSpectrum(1,{windSpeed:0,heading:0,crestBound:0.1})).toThrow();
  expect(()=>createOceanSpectrum(1,{windSpeed:12,heading:0,crestBound:0.2})).toThrow();
});
