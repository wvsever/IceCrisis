/** The functions of tsl/ once more, in plain numbers, to lay next to what the graphics card makes of them. */
export type Three = [number, number, number];
const { exp, max, min, sqrt, abs, pow } = Math, clamp = (v: number) => min(1, max(0, v));
const each = (v: Three, f: (v: number, n: number) => number) => v.map(f) as Three;

export const fresnel = (cosine: number, straight: number) => clamp(straight) + (1 - clamp(straight)) * (1 - clamp(cosine)) ** 5;
export const left = (lost: number, metres: number) => exp(-max(lost, 0) * max(metres, 0));

export const brightness = ([r, g, b]: Three) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const encode = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 0.41666) - 0.055), decode = (v: number) => (v <= 0.04045 ? v * 0.0773993808 : pow(v * 0.9478672986 + 0.0521327014, 2.4));
export const curve = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
export const curveBack = (y: number) => { const a = 1 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, c = 0.238081 * y + 0.000090537; return (sqrt(b * b + 4 * a * c) - b) / (2 * a); };
export const exposed = (light: Three, exposure: number) => each(light, (v) => encode(clamp(curve((max(v, 0) * exposure) / 0.6))));
export const lightBehind = (shown: Three, exposure: number) => each(shown, (v) => (curveBack(decode(min(v, 1))) * 0.6) / exposure);
const INTO = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]] as const, OUT = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]] as const;
const by = (m: readonly (readonly [number, number, number])[], v: Three): Three => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as Three;
export const developed = (light: Three, exposure: number) => each(by(OUT, each(by(INTO, each(light, (v) => (v * exposure) / 0.6)), curve)), (v) => encode(clamp(v)));

export const airAt = (height: number, thins: number) => exp(-max(height, 0) / thins);
/** Added up in many small steps, so not the same formula. */
export const airBetween = (from: number, to: number, thins: number) => { const n = 4000, a = from, b = to; let all = 0; for (let k = 0; k < n; k++) all += airAt(a + ((b - a) * (k + 0.5)) / n, thins); return all / n; };
export const hidden = (depth: number, sudden = 2) => 1 - exp(-(max(depth, 0) ** sudden));
export const horizonLight = (ahead: number, sky: Three, glow: Three) => each(sky, (v, n) => v + glow[n]! * forwardScatter(ahead, 0.35));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const skyShare = (light: Three, sky: number) => clamp(sky / (brightness(light) + 1e-4));
/** What two results may differ: single precision, and a little more where numbers get large. */
export const apart = (a: number, b: number) => abs(a - b) / max(1, abs(b));

/** Reference of the fitted diffuse multi-bounce visibility on a single colour channel. */
export const diffuseBounce = (visibility: number, reflectance: number) => {
  const v = clamp(visibility), r = clamp(reflectance);
  return clamp(max(v, ((2.0404 * r - 0.3324) * v + (-4.7951 * r + 0.6417)) * v * v + (2.7552 * r + 0.6903) * v));
};

/** Reference angular distributions, normalized over the sphere. */
export const rayleighPhase = (mu: number) => 3 * (1 + mu * mu) / (16 * Math.PI);
export const miePhase = (mu: number, g: number) => (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * mu) ** 1.5);

/** Calibrated angular weights; compare against the original phase formulas rather than GPU node expressions. */
export const forwardScatter = (mu: number, g: number) => clamp((miePhase(min(1, max(-1, mu)), g) - miePhase(0, g)) / (miePhase(1, g) - miePhase(0, g)));
export const skyScatter = (mu: number, elevation: number) => mix(forwardScatter(mu, 0.65), rayleighPhase(min(1, max(-1, mu))) / rayleighPhase(1), clamp(elevation) * 0.18);

export const cloudSegment = (density: number, metres: number) => -Math.expm1(-0.002 * max(density, 0) * max(metres, 0));
