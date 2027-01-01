import { expect, test } from 'vitest';
import { createOceanSpectrum, referenceOceanSample, SEA_STATES, SPECTRAL_GRID, spectrumWeight } from '../src/rendering/ocean-spectrum';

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
