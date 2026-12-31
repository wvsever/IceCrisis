import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewBearSelection } from './pb10-node.mjs';

const head = 'a'.repeat(40);
const explicit = { PB10_BEAR_STAGE: 'DEV', PB10_BEAR_COMMIT: 'b'.repeat(40), PB10_BEAR_REVISION: 'c'.repeat(64) };

test('unconfigured review preserves the legacy fixture and no new middleware', async () => {
  const result = await reviewBearSelection(head, {});
  assert.deepEqual(result.identity, {stage:'legacy-approved',selectionCommit:head,revision:null});
  assert.deepEqual(result.plugins, []);
});

test('rejects partial, malformed, unsupported and conflicting stage selection before Git access', async () => {
  for (const env of [
    {PB10_BEAR_STAGE:'DEV'}, {PB10_BEAR_COMMIT:head}, {PB10_BEAR_REVISION:'c'.repeat(64)},
    {...explicit, PB10_BEAR_STAGE:'PRD'}, {...explicit, PB10_BEAR_STAGE:'TST'},
    {...explicit, PB10_BEAR_COMMIT:'main'}, {...explicit, PB10_BEAR_REVISION:'latest'},
  ]) await assert.rejects(reviewBearSelection(head,env), /explicit DEV/);
  await assert.rejects(reviewBearSelection(head,{...explicit,ARCTIC_LEAP_BEAR_STAGE:'DEV'}), /cannot mix/);
  await assert.rejects(reviewBearSelection(head,{...explicit,ARCTIC_LEAP_BEAR_COMMIT:head}), /cannot mix/);
});
