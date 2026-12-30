import { describe, expect, it } from 'vitest';
import { atmosphericResponse, rayleighPhase, forwardPhase, forwardPhaseParameters, SCATTERING, PHASE_LAW, ATMOSPHERIC_SCATTERING_GLSL } from '../src/rendering/atmospheric-scattering';
import { atmosphericResponseNode } from '../src/rendering/shaders/scattering';
import { atmosphericResponseNode as lightingResponse } from '../src/rendering/webgpu-lighting';

describe('WG-03 shared angular phase contract', () => {
  it('uses immutable artistic coefficients and preserves the public node entry point', () => {
    expect(Object.isFrozen(SCATTERING)).toBe(true);
    expect(Object.isFrozen(PHASE_LAW)).toBe(true);
    expect(lightingResponse).toBe(atmosphericResponseNode);
    expect(PHASE_LAW).toEqual({ rayleighNormalization: 0.5, angularFactor: 2, forwardExponent: 1.5 });
  });

  it('preserves the frozen pre-consolidation oracle across elevation and angular boundaries', () => {
    for (const cosine of [-2, -1, -0.5, 0, 0.5, 0.99, 1, 2]) {
      const mu = Math.max(-1, Math.min(1, cosine));
      expect(rayleighPhase(cosine)).toBeCloseTo(0.5 * (1 + mu * mu), 14);
      for (const g of [0, 0.45, 0.88, 0.999]) {
        const peak = (1 - g) ** 2;
        expect(forwardPhaseParameters(g)).toEqual({ peak, angularScale: 2 * g });
        expect(forwardPhase(cosine, g)).toBeCloseTo((peak / (peak + 2 * g * (1 - mu))) ** 1.5, 14);
      }
      for (const h of [-1, 0, 0.1, 1, 10]) {
        const phase = (g: number) => ((1 - g) ** 2 / ((1 - g) ** 2 + 2 * g * (1 - mu))) ** 1.5;
        const actual = atmosphericResponse(h, cosine);
        expect(actual.molecular).toBeCloseTo(0.92 + 0.08 * 0.5 * (1 + mu * mu), 14);
        expect(actual.aerosol).toBeCloseTo(0.22 * phase(0.45) * Math.exp(-Math.max(h, 0) * 4) + 0.35 * phase(0.88), 14);
      }
    }
  });

  it('keeps the existing native GLSL source literal unchanged', () => {
    expect(ATMOSPHERIC_SCATTERING_GLSL).toBe(`
float atmosphericForwardPhase(float mu, float g) {
  float peak = (1.0 - g) * (1.0 - g);
  return pow(peak / (peak + 2.0 * g * (1.0 - clamp(mu, -1.0, 1.0))), 1.5);
}
vec2 atmosphericResponse(float h, float cosine) {
  float mu = clamp(cosine, -1.0, 1.0);
  float rayleigh = 0.5 * (1.0 + mu * mu);
  float aerosol = 0.22000 * atmosphericForwardPhase(mu, 0.45000) * exp(-max(h, 0.0) * 4.00000)
    + 0.35000 * atmosphericForwardPhase(mu, 0.88000);
  return vec2(0.92000 + 0.08000 * rayleigh, aerosol);
}
`);
  });
});
