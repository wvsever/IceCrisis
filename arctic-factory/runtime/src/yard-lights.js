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

// The exact HQ office has a glazed entrance return facing +X. These two
// outward-only cones approximate transmitted room light, not exterior fixtures.
// Anchor dimensions follow the entrance-glass component of its YAML definition.
export function planEntranceSpill(instances, model, lampExposure) {
  if (!['twilight', 'night'].includes(model)) return [];
  if (!Number.isFinite(lampExposure) || lampExposure < 0) throw new RangeError('invalid lamp exposure');
  const offices = instances.filter(i => i.node === 'AF-LANDMARK-001/office');
  if (offices.length > 1) throw new RangeError('entrance spill requires the single exact office');
  return offices.flatMap(i => {
    if (i.matrix.length !== 16 || !i.matrix.every(Number.isFinite)) throw new RangeError('invalid office matrix');
    return [9.65, 11.55].map((z, n) => ({
      id: i.id + '-entrance-spill-' + n, position: transform(i.matrix, [1.08, 1.65, z]),
      target: transform(i.matrix, [3.2, 0.065, z]), color: [1, 0.78, 0.56],
      intensity: 60 * lampExposure, angle: Math.PI * 38 / 180, penumbra: 0.65, range: 4.5,
    }));
  });
}

// Keep the existing yard planner contract; bound the combined review light budget.
export function planPhotographicLights(instances, model, lampExposure) {
  const lights = [...planYardLights(instances, model, lampExposure), ...planEntranceSpill(instances, model, lampExposure)];
  if (lights.length > MAX_LIGHTS) throw new RangeError('photographic light review exceeds eight fixtures');
  return lights;
}
