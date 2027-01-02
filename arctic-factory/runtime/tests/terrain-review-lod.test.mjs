import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseLevel, chooseReviewLevel, projectedErrorPixels, TERRAIN_REVIEW_MAX_ERROR_PIXELS } from '../src/lod.js';

const levels = [{ lod: 0, geometricErrorMetres: 0 }, { lod: 1, geometricErrorMetres: 2 }, { lod: 2, geometricErrorMetres: 5 }];
const policy = { type: 'distance', switchDistancesMetres: [1000, 2500] };
const terrain = 'AF-TERRAIN-001';
const view = { distance: 3000, verticalFovDegrees: 50, viewportHeight: 1080, pixelThreshold: 1 };

test('reference view retains the descriptor selection', () => {
  const choice = chooseReviewLevel(terrain, policy, levels, view);
  assert.equal(choice.lod, 2);
  assert.equal(choice.descriptorLod, 2);
  assert.equal(choice.reviewRefined, false);
});

test('narrow lens refines terrain that exceeds the photographic error ceiling', () => {
  const telephoto = { ...view, verticalFovDegrees: 25 };
  assert.equal(chooseLevel(policy, levels, telephoto).lod, 2);
  assert.ok(projectedErrorPixels(5, telephoto.distance, 25, 1080) > TERRAIN_REVIEW_MAX_ERROR_PIXELS);
  const choice = chooseReviewLevel(terrain, policy, levels, telephoto);
  assert.equal(choice.lod, 1);
  assert.equal(choice.descriptorLod, 2);
  assert.equal(choice.reviewRefined, true);
  assert.ok(choice.projectedErrorPixels <= TERRAIN_REVIEW_MAX_ERROR_PIXELS);
});

test('physical viewport height affects refinement', () => {
  assert.equal(chooseReviewLevel(terrain, policy, levels, { ...view, viewportHeight: 2160 }).lod, 1);
  assert.equal(chooseReviewLevel(terrain, policy, levels, { ...view, viewportHeight: 4320 }).lod, 0);
});

test('review does not coarsen beyond the descriptor even with a wide lens', () => {
  const wide = { ...view, distance: 900, verticalFovDegrees: 100, viewportHeight: 360 };
  assert.equal(chooseReviewLevel(terrain, policy, levels, wide).lod, 0);
});

test('fixed, policy-free and non-terrain cases preserve existing choices', () => {
  const telephoto = { ...view, verticalFovDegrees: 25 };
  for (const [asset, p] of [[terrain, { type: 'fixed', level: 2 }], [terrain, null], ['AF-GLACIER-001', policy]]) {
    assert.deepEqual(chooseReviewLevel(asset, p, levels, telephoto), chooseLevel(p, levels, telephoto));
  }
});
