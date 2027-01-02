import assert from 'node:assert/strict';
import test from 'node:test';
import { compareInputs, mayComparePixels } from '../review-match.mjs';

const review = { scene: 'AF-LANDSCAPE-006', size: '1920x1080', samples: 24 };
const picture = { renderer: 'webgpu', camera: { id: 'office-front', position: [1, 2, 3] }, lighting: { id: 'clear-daylight', exposureEv100: 13 } };
const status = (old = picture, earlier = review, current = picture) => compareInputs(review, earlier, current, old);

test('matches actual descriptor inputs rather than merely case names', () => {
  assert.equal(status(structuredClone(picture)), 'matched-inputs');
  assert.equal(status({ ...picture, camera: { ...picture.camera, position: [1, 2, 4] } }), 'incompatible-camera');
  assert.equal(status({ ...picture, lighting: { ...picture.lighting, exposureEv100: 12 } }), 'changed-lighting-inputs');
});

test('incompatible scenes, sizes and Cycles sample counts are distinguished', () => {
  assert.equal(status(picture, { ...review, scene: 'AF-LANDSCAPE-001' }), 'incompatible-scene-or-size');
  assert.equal(status(picture, { ...review, size: '1280x720' }), 'incompatible-scene-or-size');
  const cycles = { ...picture, renderer: 'cycles' };
  assert.equal(status(cycles, { ...review, samples: 48 }, cycles), 'incompatible-samples');
  assert.equal(status(picture, { ...review, samples: 48 }), 'matched-inputs');
});

test('missing provenance never claims matching, and unsuitable images are not differenced', () => {
  assert.equal(status(null), 'no-baseline');
  assert.equal(status({ renderer: 'webgpu' }), 'unverified-inputs');
  for (const s of ['matched-inputs', 'changed-lighting-inputs', 'unverified-inputs']) assert.equal(mayComparePixels(s), true);
  for (const s of ['no-baseline', 'incompatible-scene-or-size', 'incompatible-camera', 'incompatible-samples']) assert.equal(mayComparePixels(s), false);
});

test('Cycles quality, seed and thread changes cannot masquerade as matched inputs', () => {
  const cycles = { ...picture, renderer: 'cycles' };
  const defaults = { quality: 'preview', samples: 24, seed: 1, threads: 0 };
  const current = { ...review, cyclesSettings: defaults };
  assert.equal(compareInputs(current, review, cycles, cycles), 'matched-inputs');
  for (const change of [{ quality: 'full' }, { seed: 2 }, { threads: 4 }]) {
    const old = { ...review, cyclesSettings: { ...defaults, ...change } };
    assert.equal(compareInputs(current, old, cycles, cycles), 'incompatible-cycles-settings');
    assert.equal(compareInputs(current, old, picture, picture), 'matched-inputs');
  }
  assert.equal(mayComparePixels('incompatible-cycles-settings'), false);
});

test('experimental water scattering changes only Cycles comparison compatibility', () => {
  const cycles = { ...picture, renderer: 'cycles' };
  const defaults = { quality: 'preview', samples: 24, seed: 1, threads: 0 };
  const enabled = { ...review, cyclesSettings: { ...defaults, waterScattering: 0.02 } };
  const disabled = { ...review, cyclesSettings: { ...defaults, waterScattering: 0 } };
  assert.equal(compareInputs(enabled, disabled, cycles, cycles), 'incompatible-cycles-settings');
  assert.equal(compareInputs(enabled, enabled, cycles, cycles), 'matched-inputs');
  assert.equal(compareInputs(disabled, review, cycles, cycles), 'matched-inputs');
  assert.equal(compareInputs(enabled, disabled, picture, picture), 'matched-inputs');
});
