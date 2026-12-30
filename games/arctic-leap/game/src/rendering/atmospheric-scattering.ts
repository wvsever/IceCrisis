/** Analytic single-scattering-inspired clear-air response.
 * Authored sky palettes remain the spectral radiance boundary; this is not
 * a calibrated atmosphere integral or a physical exposure model.
 * All angular inputs are cosine of the source/view angle. */
export const SCATTERING = Object.freeze({
  broadG: 0.45, forwardG: 0.88, broadStrength: 0.22, forwardStrength: 0.35,
  rayleighBase: 0.92, rayleighStrength: 0.08,
  horizonFalloff: 4,
} as const);

/** Peak-normalized angular response contract, shared by all three representations. */
export const PHASE_LAW = Object.freeze({ rayleighNormalization: 0.5, angularFactor: 2, forwardExponent: 1.5 } as const);

/** CPU-side coefficient preparation; g is in [0,1), never a runtime uniform. */
export function forwardPhaseParameters(g: number) {
  return { peak: (1 - g) ** 2, angularScale: PHASE_LAW.angularFactor * g };
}

/** Rayleigh angular phase normalized to its peak (forward/backward). */
export function rayleighPhase(cosine: number): number {
  const mu = Math.max(-1, Math.min(1, cosine));
  return PHASE_LAW.rayleighNormalization * (1 + mu * mu);
}

/** Henyey–Greenstein phase divided by its forward peak, so artistic
 * strengths do not explode when anisotropy increases. g is in [0,1). */
export function forwardPhase(cosine: number, g: number): number {
  const mu = Math.max(-1, Math.min(1, cosine));
  const { peak, angularScale } = forwardPhaseParameters(g);
  return (peak / (peak + angularScale * (1 - mu))) ** PHASE_LAW.forwardExponent;
}

/** Bounded low-altitude broad aerosol glow plus a tighter forward aureole. */
export function atmosphericResponse(elevation: number, cosine: number) {
  const h = Math.max(0, elevation);
  const c = SCATTERING;
  return {
    molecular: c.rayleighBase + c.rayleighStrength * rayleighPhase(cosine),
    aerosol: c.broadStrength * forwardPhase(cosine, c.broadG) * Math.exp(-h * c.horizonFalloff)
      + c.forwardStrength * forwardPhase(cosine, c.forwardG),
  };
}

const f = (n: number) => n.toFixed(5);
const c = SCATTERING;
/** Shared legacy sky/water shader; constants come from the CPU reference. */
export const ATMOSPHERIC_SCATTERING_GLSL = /* glsl */ `
float atmosphericForwardPhase(float mu, float g) {
  float peak = (1.0 - g) * (1.0 - g);
  return pow(peak / (peak + ${PHASE_LAW.angularFactor.toFixed(1)} * g * (1.0 - clamp(mu, -1.0, 1.0))), ${PHASE_LAW.forwardExponent.toFixed(1)});
}
vec2 atmosphericResponse(float h, float cosine) {
  float mu = clamp(cosine, -1.0, 1.0);
  float rayleigh = ${PHASE_LAW.rayleighNormalization.toFixed(1)} * (1.0 + mu * mu);
  float aerosol = ${f(c.broadStrength)} * atmosphericForwardPhase(mu, ${f(c.broadG)}) * exp(-max(h, 0.0) * ${f(c.horizonFalloff)})
    + ${f(c.forwardStrength)} * atmosphericForwardPhase(mu, ${f(c.forwardG)});
  return vec2(${f(c.rayleighBase)} + ${f(c.rayleighStrength)} * rayleigh, aerosol);
}
`;
