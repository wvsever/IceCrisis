import { atmosphericResponse } from './atmospheric-scattering';
import { DAYLIGHT, type LightProfile } from './light';

/** Reference ray used for the distant water and painted land, above the waterline. */
export const HORIZON_RISE = 0.012;

/** Clear-air component of skyColor in linear radiance, for normalized direction inputs. */
export function clearSkyRadiance(x: number, y: number, z: number, light: LightProfile = DAYLIGHT): [number, number, number] {
  const { direction } = light.sun, { horizon, middle, zenith, glow: solar } = light.sky;
  const h = Math.max(y, 0), mu = x * direction.x + y * direction.y + z * direction.z;
  const a = 1 - Math.exp(-h * 8), b = 1 - Math.exp(-h * 1.5);
  const { molecular, aerosol } = atmosphericResponse(h, mu);
  const channel = (i: 0 | 1 | 2) => ((horizon[i] * (1 - a) + middle[i] * a) * (1 - b) + zenith[i] * b) * molecular + solar[i] * aerosol;
  return [channel(0), channel(1), channel(2)];
}

/** Directional horizon reference; the cloud layer begins above this elevation. */
export function horizonRadiance(heading: number, light: LightProfile = DAYLIGHT): [number, number, number] {
  const length = Math.hypot(1, HORIZON_RISE);
  return clearSkyRadiance(Math.sin(heading) / length, HORIZON_RISE / length, Math.cos(heading) / length, light);
}
