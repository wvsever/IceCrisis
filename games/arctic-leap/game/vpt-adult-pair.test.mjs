import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAdultPair } from './vpt-adult-pair.mjs';
const gameCommit = 'a'.repeat(40);
const baseline = { stage: 'DEV', commit: 'b'.repeat(40), revision: '1'.repeat(64) };
const correction = { stage: 'DEV', commit: 'c'.repeat(40), revision: '2'.repeat(64) };
const bear = 'models/polar-bear-cub.glb', levels = 'models/polar-bear-cub.levels';
const companion = 'models/iceberg.glb';
const stub = ({stage, commit, gameCommit}) => ({ receipt: { schemaVersion: 1, stage,
  selectionCommit: commit, gameCheckoutCommit: gameCommit, recordedGameCommit: gameCommit,
  revision: commit === baseline.commit ? baseline.revision : correction.revision,
  releaseEligible: false, qualification: 'UNVERIFIED',
  assets: { [bear]: (commit === baseline.commit ? '3' : '4').repeat(64),
    [levels]: '5'.repeat(64), [companion]: '6'.repeat(64) } } });
const plan = overrides => planAdultPair({ gameCommit, baseline, correction, select: stub, ...overrides });
const modify = mutate => input => { const result = stub(input); mutate(result.receipt, input); return result; };

test('paired plan freezes both revisions and identical checkout, backend and profiles', () => {
  const result = plan();
  assert.equal(result.status, 'PLAN_ONLY');
  assert.equal(result.phases.length, 17);
  for (const phase of result.phases) {
    assert.equal(phase.baseline.commit, gameCommit);
    assert.equal(phase.correction.commit, gameCommit);
    assert.equal(phase.baseline.model_revision, baseline.revision);
    assert.equal(phase.correction.model_revision, correction.revision);
    assert.equal(phase.baseline.backend, phase.correction.backend);
    assert.equal(phase.baseline.profile, phase.correction.profile);
    assert.equal(phase.baseline.build_run, 'off');
    assert.equal(phase.baseline.catalogue_slice, phase.correction.catalogue_slice);
  }
  assert.equal(result.phases[2].baseline.catalogue_slice, 'anatomy:slice');
  assert.equal(result.phases[3].baseline.catalogue_slice, 'anatomy:preview');
});
test('rejects legacy, mixed stages, moving refs and revision mismatch', () => {
  assert.throws(() => plan({ baseline: {...baseline, stage: 'legacy'} }), /matched DEV/);
  assert.throws(() => plan({ correction: {...correction, stage: 'TST'} }), /matched DEV/);
  assert.throws(() => plan({ baseline: {...baseline, commit: 'main'} }), /immutable/);
  assert.throws(() => plan({ correction: {...correction, revision: baseline.revision} }), /receipt mismatch/);
});
test('rejects identical bear bytes, companion changes and missing levels', () => {
  assert.throws(() => plan({select: modify(r => { r.assets[bear] = '3'.repeat(64); })}), /different model bytes/);
  assert.throws(() => plan({select: modify((r,i) => { if (i.commit === correction.commit) r.assets[companion] = '7'.repeat(64); })}), /companion asset/);
  assert.throws(() => plan({select: modify(r => { delete r.assets[levels]; })}), /asset receipt/);
});
test('rejects incorrect checkout, production eligibility and TST checkout mismatch', () => {
  assert.throws(() => plan({select: modify(r => { r.gameCheckoutCommit = 'd'.repeat(40); })}), /receipt mismatch/);
  assert.throws(() => plan({select: modify(r => { r.releaseEligible = true; })}), /receipt mismatch/);
  assert.throws(() => plan({baseline: {...baseline, stage: 'TST'}, correction: {...correction, stage: 'TST'},
    select: modify(r => { r.recordedGameCommit = 'd'.repeat(40); })}), /TST recorded game/);
});
test('propagates unavailable selection without legacy substitution', () => {
  assert.throws(() => plan({select: () => { throw Error('EMPTY'); }}), /EMPTY/);
});

test('plans bounded waves and never substitutes WebGPU for WebGL2 topology', () => {
  const { phases } = plan();
  const names = phases.map(p => p.name);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(phases.map(p => p.wave), [0,1,1,2,2,2,3,3,3,3,3,4,4,4,5,5,5]);
  assert.deepEqual(phases.filter(p => p.baseline.backend === 'webgl2').map(p => p.name),
    ['anatomy-isolated-topology', 'anatomy-wireframe', 'anatomy-skeleton']);
  assert.deepEqual(phases.filter(p => p.evidenceImport === 'vpt-evidence').map(p => p.name),
    ['gameplay', 'anatomy-slice']);
  assert.ok(phases.filter(p => p.wave >= 2).every(p => p.evidenceImport === 'archive-review-required'));
  assert.ok(phases.every(p => p.baseline.catalogue_slice !== 'all' || p.baseline.profile !== 'comprehensive'));
  assert.deepEqual(phases.filter(p => p.wave === 5).map(p => p.baseline.catalogue_slice),
    ['animation:locomotion', 'animation:catch', 'animation:recovery']);
});
