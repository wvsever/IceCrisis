/**
 * Seeded single-cascade spectral ocean. The height is decorative, not authoritative.
 * SI units, deep-water dispersion, Phillips-inspired spectrum with a directional
 * wind envelope and short-wave damping. The conservative crest cap deliberately
 * scales the spectral energy to the existing decorative ice-lip constraint;
 * this is not a calibrated open-ocean significant-wave-height model.
 */
export const SPECTRAL_GRID = 32;
export const SPECTRAL_PATCH_METRES = 32;
export const SEA_STATES = {
  calm: { windSpeed: 3, heading: 1.1, crestBound: 0.035 },
  rough: { windSpeed: 12, heading: 1.1, crestBound: 0.13 },
} as const;
export type SeaState = keyof typeof SEA_STATES;
export interface OceanWind { readonly windSpeed: number; readonly heading: number; readonly crestBound: number }
export interface SpectralBand { readonly patchMetres: number; readonly minWavelength: number; readonly maxWavelength: number }
/** The second patch resolves waves down to four grid cells, with no overlapping wavelengths. */
export const OCEAN_BANDS = [
  { patchMetres: 32, minWavelength: 4, maxWavelength: 33, share: 0.7 },
  { patchMetres: 8, minWavelength: 1, maxWavelength: 4, share: 0.3 },
] as const;
export const DEFAULT_SPECTRAL_BAND: SpectralBand = { patchMetres: SPECTRAL_PATCH_METRES, minWavelength: 0, maxWavelength: Infinity };
export function validateOceanWind(wind: OceanWind): OceanWind {
  if (!Number.isFinite(wind.windSpeed) || wind.windSpeed <= 0 ||
      !Number.isFinite(wind.heading) || !Number.isFinite(wind.crestBound) ||
      wind.crestBound < 0 || wind.crestBound > SEA_STATES.rough.crestBound)
    throw new RangeError('Invalid decorative ocean wind');
  return { ...wind };
}
export function spectralBandContains(band: SpectralBand, wavelength: number): boolean {
  return wavelength >= band.minWavelength && wavelength < band.maxWavelength;
}
/** Reuse the same seeded phases and dispersion during a weather transition.
 * Convex interpolation preserves Hermitian pairing and the crest bound. */
export function blendOceanCoefficients(from: Float32Array, to: Float32Array, amount: number): Float32Array {
  if (from.length !== to.length || !Number.isFinite(amount) || amount < 0 || amount > 1)
    throw new RangeError('Invalid spectral blend');
  return Float32Array.from(from, (v, i) => v + (to[i]! - v) * amount);
}
const G = 9.81, TAU = 2 * Math.PI;
const N = SPECTRAL_GRID;
const signed = (i: number) => i < N / 2 ? i : i - N;
const opposite = (i: number) => (N - i) % N;

export function spectrumWeight(kx: number, kz: number, windSpeed: number, heading: number): number {
  if (![kx, kz, windSpeed, heading].every(Number.isFinite) || windSpeed <= 0) throw new RangeError('Invalid spectrum input');
  const k2 = kx * kx + kz * kz;
  if (k2 === 0) return 0;
  const L = windSpeed * windSpeed / G;
  const projected = (kx * Math.sin(heading) + kz * Math.cos(heading)) / Math.sqrt(k2);
  // A small crosswind component avoids an entirely one-dimensional sea.
  // Counterwind energy is reduced, not eliminated.
  return Math.exp(-1 / (k2 * L * L) - k2 * 0.08 ** 2) / (k2 * k2)
    * (0.08 + 0.92 * projected * projected) * (projected < 0 ? 0.2 : 1);
}

/** Four floats per mode: initial complex amplitude, angular frequency, padding.
 * FFT indexing is unshifted. Omit DC and the two Nyquist axes to avoid ambiguous
 * directional signs. Real output follows from H(k,t)=h0(k)e^-iwt+conj(h0(-k))e^iwt.
 */
export function createOceanSpectrum(seed: number, state: SeaState | OceanWind, band: SpectralBand = DEFAULT_SPECTRAL_BAND): Float32Array {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Expected uint32 seed');
  if (typeof state === 'string' && state !== 'calm' && state !== 'rough') throw new RangeError('Unknown sea state');
  const profile = validateOceanWind(typeof state === 'string' ? SEA_STATES[state] : state);
  if (!Number.isFinite(band.patchMetres) || band.patchMetres <= 0 || !Number.isFinite(band.minWavelength) ||
      band.minWavelength < 0 || !(band.maxWavelength > band.minWavelength))
    throw new RangeError('Invalid spectral band');
  const modes = new Float32Array(N * N * 4);
  let random = seed >>> 0;
  const next = () => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return (random + 0.5) / 4294967296;
  };
  let sum = 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if ((x === 0 && z === 0) || x === N / 2 || z === N / 2) continue;
    const kx = signed(x) * TAU / band.patchMetres, kz = signed(z) * TAU / band.patchMetres;
    const amplitude = Math.sqrt(spectrumWeight(kx, kz, profile.windSpeed, profile.heading) / 2);
    const radius = Math.sqrt(-2 * Math.log(next())), angle = TAU * next();
    const i = 4 * (z * N + x);
    // Keep consuming the same random sequence across profiles and bands.
    if (!spectralBandContains(band, TAU / Math.hypot(kx, kz))) continue;
    modes[i] = amplitude * radius * Math.cos(angle);
    modes[i + 1] = amplitude * radius * Math.sin(angle);
    modes[i + 2] = Math.sqrt(G * Math.hypot(kx, kz));
    sum += Math.hypot(modes[i]!, modes[i + 1]!);
  }
  // Triangle inequality for the complete two-sided spectrum. Leave a small
  // numerical margin for Float32 coefficients and the GPU transform.
  const scale = sum > 0 ? 0.999 * profile.crestBound * N * N / (2 * sum) : 0;
  for (let i = 0; i < modes.length; i += 4) {
    modes[i] = modes[i]! * scale;
    modes[i + 1] = modes[i + 1]! * scale;
  }
  return modes;
}

/** Slow independent inverse DFT at a grid sample, for qualification only.
 * Never call per gameplay frame or use readback to control gameplay.
 */
export function referenceOceanSample(modes: Float32Array, seconds: number, x: number, z: number) {
  if (modes.length !== N * N * 4 || !Number.isFinite(seconds) ||
      !Number.isInteger(x) || !Number.isInteger(z) || x < 0 || z < 0 || x >= N || z >= N) throw new RangeError('Invalid sample');
  let real = 0, imaginary = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = 4 * (j * N + i), b = 4 * (opposite(j) * N + opposite(i));
    const theta = modes[a + 2]! * seconds, c = Math.cos(theta), s = Math.sin(theta);
    const ar = modes[a]!, ai = modes[a + 1]!, br = modes[b]!, bi = modes[b + 1]!;
    const re = (ar + br) * c + (ai + bi) * s;
    const im = (ai - bi) * c + (br - ar) * s;
    const phase = TAU * (i * x + j * z) / N, pc = Math.cos(phase), ps = Math.sin(phase);
    real += re * pc - im * ps;
    imaginary += re * ps + im * pc;
  }
  return [real / (N * N), imaginary / (N * N)] as const;
}
