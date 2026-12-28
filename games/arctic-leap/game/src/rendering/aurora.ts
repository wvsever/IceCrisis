/**
 * Northern lights: a few curtains that hang far above the sea and fold slowly.
 * The sky walks up through them in steps; the water only needs one step, because its waves blur them anyway.
 * Needs `skyNoise`.
 */
export const AURORA_GLSL = /* glsl */ `
uniform float uAurora; // game time in seconds
/** How much light a curtain gives above this spot, in x, and how far along the curtain the spot lies, in y. */
vec2 auroraCurtain(vec2 p, float soft) {
  float t = uAurora;
  // Large bends first, then folds that travel along the curtain.
  p.y += 1.1 * (skyNoise(vec2(p.x * 0.28 + t * 0.010, 3.7)) - 0.5) * 3.0;
  p += 0.42 * vec2(skyNoise(p * 0.9 + vec2(t * 0.021, 1.0)) - 0.5, skyNoise(p * 0.9 + vec2(7.0, t * 0.017)) - 0.5) * 2.0;
  p.y += 0.10 * sin(p.x * 5.0 + t * 0.12 + 3.0 * skyNoise(p * 0.6));
  float row = p.y / 1.9, id = floor(row), across = (row - id - 0.5) * 1.9;
  // Sharp on the near side, fading on the far side.
  float sheet = exp(-abs(across) * (across < 0.0 ? mix(17.0, 4.0, soft) : mix(8.0, 3.0, soft)));
  // Every curtain is bright in some places and gone in others.
  float patchy = smoothstep(0.30, 0.75, skyNoise(vec2(p.x * 0.38 - t * 0.016 + id * 13.7, id * 5.1 + t * 0.006)));
  return vec2(sheet * patchy, p.x + id * 31.0);
}
/** Green, turning violet and a little red towards the top. */
vec3 auroraTint(float up) { return mix(vec3(0.10, 1.00, 0.42), vec3(0.46, 0.20, 0.72), smoothstep(0.30, 0.95, up)); }
vec3 aurora(vec3 d, float jitter) {
  if (d.y < 0.02) return vec3(0.0);
  vec3 sum = vec3(0.0);
  float slant = 1.0 / (d.y + 0.10);
  for (int i = 0; i < AURORA_STEPS; i++) {
    float up = (float(i) + jitter) / float(AURORA_STEPS);
    // The lower edge is sharp; above it the light fades out slowly.
    float high = 1.0 + 0.85 * up, fade = smoothstep(0.0, 0.05, up) * exp(-3.3 * up);
    vec2 c = auroraCurtain(d.xz * slant * high, 0.0);
    // Rays stand upright, so they depend only on the place along the curtain.
    float ray = 0.35 + 0.65 * smoothstep(0.25, 0.85, 0.6 * skyNoise(vec2(c.y * 9.0, uAurora * 0.05)) + 0.4 * skyNoise(vec2(c.y * 27.0, uAurora * 0.09)));
    sum += auroraTint(up) * (c.x * fade * mix(1.0, ray, smoothstep(0.0, 0.3, up)));
  }
  return sum * (4.2 / float(AURORA_STEPS)) * smoothstep(0.02, 0.09, d.y) * AURORA_LIGHT;
}
/** The same curtains without rays, as rough water shows them. */
vec3 auroraSoft(vec3 d) {
  vec2 p = d.xz / (d.y + 0.10);
  // Wide and even: every wave points somewhere else, and sharp curtains would break up into grains.
  return vec3(0.12, 0.95, 0.45) * auroraCurtain(p * 1.15, 1.0).x * 0.32 * smoothstep(0.02, 0.09, d.y) * AURORA_LIGHT;
}`;

/** Steps up through the curtains, per graphics level. */
export const AURORA_STEPS = { low: 8, medium: 18, high: 30 } as const;
/** Brightness of the light that the curtains throw on the ice: it swells and fades over many seconds and never flashes. */
export const auroraGlow = (time: number) => 0.8 + 0.13 * Math.sin(time * 0.11) + 0.07 * Math.sin(time * 0.17 + 1.3);
