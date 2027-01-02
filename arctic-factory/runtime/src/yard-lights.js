// Photographic local lights attached to existing verified geometry, not game lighting.
// The offsets identify the underside of landmark.py's yard_lamp optical aperture.
const NODE = 'AF-LANDMARK-001/yard_lamp', MAX_LIGHTS = 8;
const APERTURE = [0, 4.35, -0.41], GROUND = [0, 0, -0.41];
const transform = (m, [x, y, z]) => [0, 1, 2].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);

export function planYardLights(instances, model, lampExposure) {
  if (!['twilight', 'night'].includes(model)) return [];
  if (!Number.isFinite(lampExposure) || lampExposure < 0) throw new RangeError('invalid lamp exposure');
  const fixtures = instances.filter(i => i.node === NODE).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (fixtures.length > MAX_LIGHTS) throw new RangeError('yard light review exceeds eight fixtures');
  return fixtures.map(i => {
    if (i.matrix.length !== 16 || !i.matrix.every(Number.isFinite)) throw new RangeError('invalid fixture matrix');
    return { id: i.id, position: transform(i.matrix, APERTURE), target: transform(i.matrix, GROUND),
      color: [1, 0.78, 0.56], intensity: 300 * lampExposure, angle: Math.PI * 48 / 180,
      penumbra: 0.35, range: 14 };
  });
}
