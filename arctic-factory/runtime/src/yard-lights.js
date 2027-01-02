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
