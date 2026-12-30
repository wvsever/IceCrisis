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
  assert.equal(result.phases.length, 3);
  for (const phase of result.phases) {
    assert.equal(phase.baseline.commit, gameCommit);
    assert.equal(phase.correction.commit, gameCommit);
    assert.equal(phase.baseline.model_revision, baseline.revision);
    assert.equal(phase.correction.model_revision, correction.revision);
    assert.equal(phase.baseline.backend, 'both');
    assert.equal(phase.baseline.build_run, 'off');
    assert.equal(phase.baseline.catalogue_slice, phase.correction.catalogue_slice);
  }
  assert.equal(result.phases[2].baseline.catalogue_slice, 'anatomy:preview');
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
