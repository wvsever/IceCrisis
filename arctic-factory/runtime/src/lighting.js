// Lighting recipes: descriptor units in, pre-exposed linear radiance out. Pure functions, no GPU state.
//
// Units: sun illuminance in lux on a surface facing the sun, sky luminance in cd/m2. All light is
// multiplied by the camera exposure on the CPU (pre-exposure), so half-float targets never overflow
// and renderer.toneMappingExposure stays at 1.

/** Azimuth clockwise from -Z seen from above; elevation from the horizon. Returns the unit vector towards the sun. */
export function sunDirection(azimuthDegrees, elevationDegrees) {
  const a = azimuthDegrees * Math.PI / 180, e = elevationDegrees * Math.PI / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

/** Saturation-based exposure (ISO 12232, lens constant 0.65): a luminance of 1.2 * 2^EV100 cd/m2 maps to 1. */
export const exposureFromEv100 = ev100 => 1 / (1.2 * 2 ** ev100);

const RECIPES = {
  // Luminances are artistic estimates inside published daylight ranges, not measurements. Clear and golden follow the colours of
  // light scattered in real air, as the path-traced pictures draw it: fitted to Blender's Nishita sky with the sun at 28 and 9
  // degrees, outside ten degrees around the sun, with the light on level ground kept. An invented, bluer sky made all shade blue.
  clear: { zenith: [460, 1580, 4320], horizon: [8620, 10780, 10750], sunward: [31740, 30420, 26140], glow: 0.10, cloudCover: 0.22, cloudLuminance: 9000 },
  overcast: { zenith: [5900, 6200, 6500], horizon: [3150, 3400, 3700], sunward: [3700, 3900, 4100], glow: 0.02, cloudCover: 1, cloudLuminance: 5600 },
  golden: { zenith: [40, 300, 1120], horizon: [2620, 3310, 2690], sunward: [13560, 11090, 6870], glow: 0.16, cloudCover: 0.35, cloudLuminance: 2400 },
};

const vec3 = (v, fallback, name) => {
  if (v === undefined) return [...fallback];
  if (!Array.isArray(v) || v.length !== 3 || !v.every(x => Number.isFinite(x) && x >= 0)) throw new Error(`Lighting ${name} must be three finite non-negative numbers`);
  return [...v];
};
const number = (v, fallback, name, min = -Infinity, max = Infinity) => {
  const x = v ?? fallback;
  if (!Number.isFinite(x) || x < min || x > max) throw new Error(`Lighting ${name} is out of range: ${x}`);
  return x;
};

const SKY_PARAMETERS = ['luminanceScale', 'zenithScale', 'horizonScale', 'sunwardScale', 'cloudCover', 'cloudLuminance', 'glow', 'groundAlbedo'];

/** Validates a scene-descriptor lighting profile and fills documented defaults. */
export function normalizeLighting(profile) {
  if (typeof profile?.id !== 'string') throw new Error('Lighting profile needs an id');
  const elevation = number(profile.sunElevationDegrees, undefined, 'sunElevationDegrees', -90, 90);
  const slug = profile.sky?.recipe ?? '', parameters = profile.sky?.parameters ?? {};
  const model = /overcast/.test(slug) ? 'overcast' : /golden/.test(slug) ? 'golden' : /clear|daylight/.test(slug) ? 'clear' : null;
  if (!model) throw new Error(`Unknown sky recipe ${JSON.stringify(slug)}`);
  const recipe = RECIPES[model];
  const p = name => number(parameters[name], 1, `sky.${name}`, 0);
  const scaled = (v, name) => v.map(x => x * p('luminanceScale') * p(name));
  const tint = vec3(profile.haze?.colour, [1, 1, 1], 'haze.colour'), peak = Math.max(...tint);
  return {
    id: profile.id,
    sun: {
      azimuthDegrees: number(profile.sunAzimuthDegrees, undefined, 'sunAzimuthDegrees'),
      elevationDegrees: elevation,
      color: vec3(profile.sunColour, [1, 1, 1], 'sunColour'),
      illuminanceLux: number(profile.sunIlluminanceLux, undefined, 'sunIlluminanceLux', 0, 2e5),
    },
    sky: {
      model,
      // Mean diffuse reflectance of the ground visible around the scene, not a material override.
      groundAlbedo: number(parameters.groundAlbedo, 0.22, 'sky.groundAlbedo', 0, 1),
      zenith: scaled(recipe.zenith, 'zenithScale'), horizon: scaled(recipe.horizon, 'horizonScale'), sunward: scaled(recipe.sunward, 'sunwardScale'),
      cloudLuminance: p('luminanceScale') * number(parameters.cloudLuminance, recipe.cloudLuminance, 'sky.cloudLuminance', 0),
      cloudCover: number(parameters.cloudCover, recipe.cloudCover, 'sky.cloudCover', 0, 1),
      glow: number(parameters.glow, recipe.glow, 'sky.glow', 0, 1),
    },
    haze: {
      // The sky decides how bright haze is; the descriptor colour only tints it (hue, normalised to a peak of 1).
      tint: peak > 0 ? tint.map(x => x / peak) : [1, 1, 1],
      extinctionPerMetre: number(profile.haze?.densityPerMetre, undefined, 'haze.densityPerMetre', 0, 1),
      scaleHeightMetres: number(profile.haze?.heightFalloffMetres, 1e7, 'haze.heightFalloffMetres', 1), // null: no falloff
    },
    exposureEv100: number(profile.exposureEv100, undefined, 'exposureEv100', -10, 24),
    ignored: Object.keys(parameters).filter(k => !SKY_PARAMETERS.includes(k)).sort(),
  };
}

const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

// Decay of the horizon brightening with the sine of elevation; sky.js uses the same constant.
export const HORIZON_DECAY = 3.2;
// Share of the brighter sky on the side of the sun that haze over land shows: most of such a ray lies in the shadow of mountains.
export const HAZE_SUNWARD = 0.3;

/** CPU copy of the cloud-free sky in sky.js; used for the water body and receipts. */
export function skyLuminance(p, dir) {
  const s = sunDirection(p.sun.azimuthDegrees, p.sun.elevationDegrees);
  const y = Math.max(dir[1], 0);
  const facing = Math.max(0, (dir[0] * s[0] + dir[2] * s[2]) / Math.max(1e-6, Math.hypot(dir[0], dir[2]) * Math.hypot(s[0], s[2])));
  const horizon = mix(p.sky.horizon, p.sky.sunward, facing ** 3);
  return mix(p.sky.zenith, horizon, Math.exp(-y * HORIZON_DECAY));
}

/** Mean of the diffuse sky illuminance on a horizontal surface, in lux per channel. */
export function skyIlluminance(p, rings = 24, sectors = 48) {
  const sum = [0, 0, 0];
  for (let r = 0; r < rings; r++) for (let k = 0; k < sectors; k++) {
    // Cosine-weighted hemisphere samples.
    const sin2 = (r + 0.5) / rings, a = (k + 0.5) / sectors * 2 * Math.PI, s = Math.sqrt(sin2);
    const L = skyLuminance(p, [s * Math.cos(a), Math.sqrt(1 - sin2), s * Math.sin(a)]);
    for (let i = 0; i < 3; i++) sum[i] += L[i] * Math.PI / (rings * sectors);
  }
  return sum;
}
