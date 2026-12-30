import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileReceipts } from './reconcile-backends.mjs';
import { requiredProbes } from './coverage-contract.mjs';
import { newDomainValue } from './domain-receipt-fixtures.mjs';
const head = 'a'.repeat(40);
const rec = (name, value) => ({ name, body: JSON.stringify(value) });
const frame = tick => ({ tick, stateUnchanged: true, bearPosition: [1,2,3], floePositions: [[1,2,3]], expectedFloes: [[1,2,3]], draws: 1, triangles: 1, distinctColors: 17 });
function value(w, backend) {
  const base = { head, requested: backend, actual: w.actual, status: w.status };
  const domain = newDomainValue(w, head, backend);
  if (domain) return domain;
  if (w.array) return [{ actual: w.actual }];
  if (w.playable) {
    if (backend === 'webgl2') return { ...base, status: 'explicit-webgpu-rejected', actual: null };
    const graphics = { backend, phase: 'ready', gpuFailure: null, gpuFramesCompleted: 1, nodePresentedFrames: 1 };
    return { ...base, status: 'playable-vertical-slice', actual: backend,
      compositor: { actual: backend, validation: null, loss: null, red: 4096, total: 4096 },
      before: graphics, finalGraphics: graphics, aimedTick: 10, airborneTick: 12, frozen: 15,
      report: { passes: { main: { calls: 1, triangles: 1 } } }, errors: [] };
  }
  if (w.gpu01) {
    const r = { backend: 'webgl2', phase: 'ready', probe: { status: backend === 'webgpu' ? (w.gpu01 === 'frame' ? 'webgpu-frame-verified' : 'webgpu-recovery-verified') : 'api-unavailable' } };
    return { ...base, results: [r,r], report: r };
  }
  if (w.ocean || w.ice) return { ...base, status: { actual: backend, status: 'ready' }, measurements: [{ actual: backend }], navigations: 1, fixtureDelivery: 'prebuilt-static-preview', errors: [], external: [] };
  if (w.effects) return { ...base, status: { actual: backend, status: 'ready', seed: 123, passes: ['prints','foam','air','snowfall'] }, errors: [], external: [],
    frames: ['prints','foam','air','snowfall','all'].map(pass => ({ actual: backend, pass, time: 1.55, draws: 1, changed: 1, hash: 123, alive: { prints: 1, foam: 1, air: 1 } })) };
  if (w.farBerg) return { ...base, frames: ['low','medium','high','high','high'].map(quality => ({ requested: backend, actual: backend, quality, expectedTriangles: 2, submitted: 2, triangles: 2, draws: 1, distinctColors: 2 })) };
  if (w.brash) return { ...base, frames: [{ actual: backend }] };
  if (w.reflectionEdge) return { ...base, errors: [], result: { actual: backend, status: 'rendered', widths: [0.01,0.02], errors: [], samples: { outsideLeft:[0], leftEdge:[0], outsideRight:[0], outsideTop:[0], outsideBottom:[0], behind:[0], atEye:[0], leftInside:[255], center:[255], leftHalf:[128], rightHalf:[128], bottomHalf:[128], topHalf:[128], cornerHalf:[64] } } };
  if (w.composition) return { ...base, result: { status: 'rendered', actual: backend, seed: 123, models: ['bear'], bearClips: ['walk'], fishClips: ['swim'], first: frame(0), second: frame(60), errors: [] }, errors: [], external: [] };
  return base;
}
function fixture() {
  const receipts = {};
  for (const [backend, suite] of [['webgpu','capability'], ['webgl2','capability'], ['webgpu','tsl-fixtures']]) {
    const artifacts = [];
    const tests = requiredProbes(suite, backend).map(r => ({
      name: r.file + ' > ' + r.title, outcome: 'expected',
      attempts: [{ status: 'passed', witnesses: r.witnesses.flatMap(w => {
        const a = rec(w.name, value(w, backend));
        if (w.artifact) { artifacts.push(a); return []; } return [a];
      }) }],
    }));
    receipts[backend+'/'+suite] = { schema: 1, head, requested: backend, suite, environment: 'software CPU runner', suiteStatus: 'passed', mandatoryProbesComplete: true, missingRequiredWitnesses: [], tests, artifacts, gaps: [] };
  }
  return receipts;
}
test('all lanes reconcile with exact canonical pose parity', () => {
  const result = reconcileReceipts(head, fixture(), 'success');
  assert.equal(result.status, 'verified');
  assert.equal(result.canonicalProjectionParity, true);
  assert.equal(result.effectsPoolParity, true);
});
test('failed matrix, absent lane, stale head, missing witness and changed pose fail closed', () => {
  assert.equal(reconcileReceipts(head, fixture(), 'failure').status, 'failed');
  for (const mutate of [
    x => delete x['webgpu/tsl-fixtures'],
    x => { x['webgl2/capability'].head = 'b'.repeat(40); },
    x => { x['webgpu/capability'].tests.pop(); },
    x => { x['webgl2/capability'].mandatoryProbesComplete = false; },
    x => { const a = x['webgl2/capability'].artifacts.find(a => a.name === 'node-composition.json'); const v = JSON.parse(a.body); v.result.second.bearPosition[0] = 9; a.body = JSON.stringify(v); },
  ]) { const input = fixture(); mutate(input); assert.equal(reconcileReceipts(head, input, 'success').status, 'failed'); }
});

test('cross-backend effects compare pool occupancy but not pixel hashes', () => {
  const input = fixture();
  const test = input['webgl2/capability'].tests.find(t => t.name.includes('effects-runtime.spec.mjs'));
  const receipt = test.attempts[0].witnesses.find(w => w.name === 'effects-runtime-witness');
  const value = JSON.parse(receipt.body);
  value.frames[0].hash = 321; receipt.body = JSON.stringify(value);
  assert.equal(reconcileReceipts(head, input, 'success').status, 'verified');
  value.frames[0].alive.air++; receipt.body = JSON.stringify(value);
  const mismatch = reconcileReceipts(head, input, 'success');
  assert.equal(mismatch.status, 'failed');
  assert.equal(mismatch.effectsPoolParity, false);
});

test('reconciliation rejects tampered functional and security witness bodies even with green test metadata', () => {
  for (const backend of ['webgpu','webgl2']) for (const [name,mutate] of [
    ['capability',x=>{x.checks.pixel=[0,0,0,255];}],
    ['game-startup',x=>{x.errors=['runtime error'];}],
    ['negative-shader-paths',x=>{x.recovered=false;}],
    ['csp-negative-paths',x=>{x.violations=[];}],
    ['insecure-context',x=>{x.gpuExposed=true;}],
  ]) {
    const input=fixture();
    const witness=input[backend+'/capability'].tests.flatMap(t=>t.attempts[0].witnesses).find(w=>w.name===name);
    const value=JSON.parse(witness.body);mutate(value);witness.body=JSON.stringify(value);
    assert.equal(reconcileReceipts(head,input,'success').status,'failed',backend+'/'+name);
  }
});
