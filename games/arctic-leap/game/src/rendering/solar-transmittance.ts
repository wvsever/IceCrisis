import { DAYLIGHT, type LightProfile, type Radiance } from './light';

/** Effective homogeneous spherical atmosphere, not a calibrated density model.
 * Lengths in kilometres; optical depths are provisional residual artistic
 * coefficients, because the profile disc palette already includes coloration. */
export const SOLAR_EXTINCTION = Object.freeze({
  radius: 6371, effectiveHeight: 8,
  residualRayleigh: 0.025, residualAerosol: 0.012,
  wavelengths: [650, 550, 450] as const, referenceWavelength: 550,
});

/** Relative path through the shell, normalized to one at the zenith.
 * Rationalized quadratic avoids subtracting two nearly equal large numbers.
 * Input is sine of solar elevation; the below-horizon case clamps to the
 * finite tangent path (the existing sky owns visibility of the solar disc). */
export function solarAirMass(elevation: number): number {
  const { radius: r, effectiveHeight: h } = SOLAR_EXTINCTION;
  const mu = Math.max(0, Math.min(1, elevation));
  const k = h * (2 * r + h);
  return (2 * r + h) / (Math.sqrt(r * r * mu * mu + k) + r * mu);
}

/** Differential transmission relative to the authored daylight baseline.
 * Preserve the palette at and above that reference; do not brighten the
 * already authored source. Neutral inspection, overcast and moonlight are
 * deliberately exempt. This is a visible-disc correction only; directional
 * light and indirect environment radiance retain their authored intensities. */
export function solarDiscTransmission(light: LightProfile): Radiance {
  if (light.night || light.name !== 'golden-hour') return [1, 1, 1];
  const excess = Math.max(0, solarAirMass(light.sun.direction.y) - solarAirMass(DAYLIGHT.sun.direction.y));
  const { residualRayleigh, residualAerosol, referenceWavelength, wavelengths } = SOLAR_EXTINCTION;
  const band = (wavelength: number) => {
    const ratio = referenceWavelength / wavelength;
    return Math.exp(-excess * (residualRayleigh * ratio ** 4 + residualAerosol * ratio));
  };
  return [band(wavelengths[0]), band(wavelengths[1]), band(wavelengths[2])];
}
