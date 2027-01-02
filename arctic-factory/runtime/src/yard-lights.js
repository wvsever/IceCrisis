// Photographic local lights are authored on verified scene instances, in local metres.
// Neither renderer needs knowledge of a particular asset, building or fixture type.
const MAX_LIGHTS = 8;
const vec3 = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const within = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const transform = (m, [x, y, z]) => [0, 1, 2].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);

export function planPhotographicLights(instances, model, lampExposure) {
  if (!['twilight', 'night'].includes(model)) return [];
  if (!Number.isFinite(lampExposure) || lampExposure < 0) throw new RangeError('invalid lamp exposure');
  const lights = [], ids = new Set();
  for (const i of instances) for (const l of i.photographicLights ?? []) {
    if (lights.length >= MAX_LIGHTS) throw new RangeError('photographic light review exceeds eight fixtures');
    if (!Array.isArray(i.matrix) || i.matrix.length !== 16 || !i.matrix.every(Number.isFinite)) throw new RangeError('invalid fixture matrix');
    if (typeof l.id !== 'string' || !l.id || ids.has(l.id)) throw new RangeError('invalid or duplicate photographic light id');
    if (!vec3(l.position) || !vec3(l.target) || !vec3(l.color) || !l.color.every(c => within(c, 0, 1)) ||
        !within(l.intensityCandela, 0, 20000) || !within(l.halfAngleDegrees, 1, 89) ||
        !within(l.penumbra, 0, 1) || !within(l.rangeMetres, 0.1, 100)) throw new RangeError('invalid photographic light parameters');
    const position = transform(i.matrix, l.position), target = transform(i.matrix, l.target);
    if (!vec3(position) || !vec3(target) || Math.hypot(...position.map((v, j) => v - target[j])) < 1e-6) throw new RangeError('invalid photographic light direction');
    ids.add(l.id);
    lights.push({ id: l.id, position, target, color: [...l.color], intensity: l.intensityCandela * lampExposure,
      angle: Math.PI * l.halfAngleDegrees / 180, penumbra: l.penumbra, range: l.rangeMetres });
  }
  return lights.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

// Fixed photographic views may spend a small, explicit shadow budget on local
// lights. Rank by subject distance relative to the light's authored reach so
// narrow entrance spill wins close views, but wider yard lights win overviews.
export const LOCAL_SHADOW_LIMIT = 2;
export const LOCAL_SHADOW_SIZE = 512;
export function planLocalShadows(lights, subject) {
  if (!vec3(subject)) throw new RangeError('invalid photographic shadow subject');
  return lights.filter(l => l.intensity > 0).map(l => ({
    id: l.id, score: Math.hypot(...l.target.map((v, i) => v - subject[i])) / l.range,
    mapSize: LOCAL_SHADOW_SIZE, near: Math.min(0.1, l.range / 4), far: l.range,
    normalBias: Math.min(0.015, l.range / LOCAL_SHADOW_SIZE), radius: 1,
  })).sort((a, b) => a.score - b.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, LOCAL_SHADOW_LIMIT);
}
