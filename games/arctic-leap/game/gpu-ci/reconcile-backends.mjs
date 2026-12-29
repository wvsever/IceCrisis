import { isDeepStrictEqual } from 'node:util';
import { inspectRequired } from './coverage-contract.mjs';

export const lanes = [
  { backend: 'webgpu', suite: 'capability', file: 'coverage.json' },
  { backend: 'webgl2', suite: 'capability', file: 'coverage.json' },
  { backend: 'webgpu', suite: 'tsl-fixtures', file: 'tsl-fixture-coverage.json' },
];

function composition(receipt) {
  const entries = receipt?.artifacts?.filter(a => a.name === 'node-composition.json') ?? [];
  if (entries.length !== 1) throw Error('Expected exactly one composition witness');
  const { result } = JSON.parse(entries[0].body);
  const position = (v, size) => Array.isArray(v) && v.length === size && v.every(Number.isFinite);
  const frame = (f, tick) => {
    if (f?.tick !== tick || f.stateUnchanged !== true || !position(f.bearPosition, 3) ||
        !Array.isArray(f.floePositions) || !f.floePositions.length ||
        !f.floePositions.every(p => position(p, 3)) ||
        !isDeepStrictEqual(f.floePositions, f.expectedFloes)) throw Error('Invalid authoritative pose witness at tick ' + tick);
    return { tick, bearPosition: f.bearPosition, floePositions: f.floePositions };
  };
  if (result?.seed !== 123 || !Array.isArray(result.models) || !result.models.length ||
      !Array.isArray(result.bearClips) || !result.bearClips.length ||
      !Array.isArray(result.fishClips) || !result.fishClips.length) throw Error('Invalid canonical composition identity');
  return { seed: result.seed, models: result.models, bearClips: result.bearClips, fishClips: result.fishClips,
    first: frame(result.first, 0), second: frame(result.second, 60) };
}

function effectsProjection(receipt) {
  const matches = receipt.tests.filter(t => t.name.includes('effects-runtime.spec.mjs') &&
    t.name.endsWith(' > GPU-07 all pooled effect passes render on the actual requested backend'));
  if (matches.length !== 1) throw Error('Expected exactly one effects test');
  const witnesses = matches[0].attempts[0].witnesses.filter(w => w.name === 'effects-runtime-witness');
  if (witnesses.length !== 1) throw Error('Expected exactly one effects witness');
  const value = JSON.parse(witnesses[0].body);
  // Compare deterministic pool occupancy, not GPU pixels, draw counts or timings.
  return { seed: value.status.seed, passes: value.status.passes,
    frames: value.frames.map(f => ({ pass: f.pass, time: f.time, alive: f.alive })) };
}

export function reconcileReceipts(head, receipts, matrixResult) {
  const problems = [], inventory = [], projections = {}, effects = {};
  if (!/^[0-9a-f]{40}$/.test(head ?? '')) problems.push('Missing exact checkout head');
  if (matrixResult !== 'success') problems.push('Backend matrix did not succeed: ' + matrixResult);
  for (const lane of lanes) {
    const key = lane.backend + '/' + lane.suite;
    const r = receipts[key];
    try {
      if (!r || r.schema !== 1 || r.head !== head || r.requested !== lane.backend || r.suite !== lane.suite ||
          r.environment !== 'software CPU runner' || r.suiteStatus !== 'passed' || r.mandatoryProbesComplete !== true ||
          !Array.isArray(r.missingRequiredWitnesses) || r.missingRequiredWitnesses.length ||
          !Array.isArray(r.tests) || !r.tests.length || !Array.isArray(r.gaps) ||
          r.tests.some(t => t.outcome !== 'expected' || t.attempts?.length !== 1 || t.attempts[0].status !== 'passed'))
        throw Error('Missing, failed or mismatched lane receipt');
      const missing = inspectRequired({ suite: lane.suite, backend: lane.backend, head, tests: r.tests, artifacts: r.artifacts ?? [] });
      if (missing.length) throw Error('Inventory mismatch: ' + JSON.stringify(missing));
      inventory.push({ key, tests: r.tests.length, gaps: r.gaps });
      if (lane.suite === 'capability') {
        projections[lane.backend] = composition(r);
        effects[lane.backend] = effectsProjection(r);
      }
    } catch (error) { problems.push(key + ': ' + error.message); }
  }
  const both = Boolean(projections.webgpu && projections.webgl2);
  const parity = both && isDeepStrictEqual(projections.webgpu, projections.webgl2);
  if (!parity) problems.push(both ? 'Canonical simulation projection differs between backends' : 'Missing canonical simulation projection');
  const effectsParity = Boolean(effects.webgpu && effects.webgl2) && isDeepStrictEqual(effects.webgpu, effects.webgl2);
  if (!effectsParity) problems.push('Missing or divergent deterministic effects pool projection');
  return { schema: 1, head, matrixResult, status: problems.length ? 'failed' : 'verified',
    inventory, canonicalProjectionParity: parity, effectsPoolParity: effectsParity, projections, effects, problems,
    scope: 'Software backend fixture reconciliation only; not full playable WebGPU, pixel equivalence, hardware performance or release acceptance' };
}
