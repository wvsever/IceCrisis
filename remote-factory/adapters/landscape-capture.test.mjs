import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLandscape } from './landscape-capture-cli.mjs';

const main = 'a'.repeat(40), commit = 'b'.repeat(40);
const layout = { sceneId: 'AF-LANDSCAPE-001', cameras: [{ id: 'fjord-overview' }], lighting: { profiles: [{ id: 'clear-daylight' }] } };
const request = { operation: 'landscape.capture', baseCommit: commit,
  parameters: { scene: 'AF-LANDSCAPE-001', camera: 'fjord-overview', lighting: 'clear-daylight' } };
const world = (value = layout) => ({ ancestor: older => older === commit, read: () => Buffer.from(JSON.stringify(value)) });

test('names the commit and the exact layout', () => {
  const { resolved } = resolveLandscape(request, main, world());
  assert.equal(resolved.sceneCommit, commit);
  assert.match(resolved.layoutSha256, /^[0-9a-f]{64}$/);
});
test('refuses what does not exist at that commit', () => {
  const ask = parameters => ({ ...request, parameters: { ...request.parameters, ...parameters } });
  assert.throws(() => resolveLandscape(ask({ camera: 'other' }), main, world()), /no camera/);
  assert.throws(() => resolveLandscape(ask({ lighting: 'other' }), main, world()), /no light/);
  assert.throws(() => resolveLandscape(ask({ scene: '../x' }), main, world()), /unsupported/);
  assert.throws(() => resolveLandscape(request, main, world({ ...layout, sceneId: 'AF-LANDSCAPE-002' })), /another scene/);
  assert.throws(() => resolveLandscape({ ...request, baseCommit: main }, main, world()), /not on main/);
  assert.throws(() => resolveLandscape(request, main, { ...world(), read: () => { throw Error('missing'); } }), /missing/);
});

test('office scene uses its own fixed cameras', () => {
  const office = { sceneId: 'AF-LANDSCAPE-006', cameras: [{ id: 'office-overview' }], lighting: layout.lighting };
  const ask = { ...request, parameters: { ...request.parameters, scene: office.sceneId, camera: 'office-overview' } };
  assert.equal(resolveLandscape(ask, main, world(office)).resolved.sceneCommit, commit);
  assert.throws(() => resolveLandscape({ ...ask, parameters: { ...ask.parameters, camera: 'fjord-overview' } }, main, world(office)), /no camera/);
});

import { readFileSync } from 'node:fs';

test('harbour review cameras resolve against the real settlement layout', () => {
  const scene = 'AF-LANDSCAPE-002';
  const bytes = readFileSync(new URL('../../arctic-factory/scenes/' + scene + '.layout.json', import.meta.url));
  const registry = JSON.parse(readFileSync(new URL('../contracts/operations.json', import.meta.url)));
  const allowed = registry.operations['landscape.capture'].parameters;
  assert.ok(allowed.scene.includes(scene));
  const cameras = ["settlement-overview","settlement-harbour","settlement-village","harbour-quay-deck","harbour-overhead"];
  const env = { ancestor: older => older === commit, read: (_, path) => path.endsWith('.layout.json') ? bytes : Buffer.from('entrypoint') };
  for (const camera of cameras) {
    assert.ok(allowed.camera.includes(camera));
    const ask = { ...request, parameters: { ...request.parameters, scene, camera } };
    assert.equal(resolveLandscape(ask, main, env).resolved.sceneCommit, commit);
  }
  assert.throws(() => resolveLandscape({ ...request, parameters: { ...request.parameters, scene, camera: 'office-front' } }, main, env), /no camera/);
});

test('road and parking review allowlists agree with the real layouts and refuse cross-scene requests', () => {
  const registry = JSON.parse(readFileSync(new URL('../contracts/operations.json', import.meta.url)));
  const allowed = registry.operations['landscape.capture'].parameters;
  const schema = JSON.parse(readFileSync(new URL('../contracts/request.schema.json', import.meta.url)));
  const findLandscape = value => {
    if (!value || typeof value !== 'object') return undefined;
    if (value.properties?.operation?.const === 'landscape.capture' && value.properties?.parameters?.properties?.camera) return value;
    return Object.values(value).map(findLandscape).find(Boolean);
  };
  const parameters = findLandscape(schema).properties.parameters.properties;
  const groups = [
    ['AF-LANDSCAPE-006', ["office-parking-pedestrian","office-parking-driver","office-parking-detail","office-parking-overhead"]],
    ['AF-LANDSCAPE-007', ["road-pedestrian","road-driver","road-detail","road-overhead"]],
  ];
  for (const [scene, cameras] of groups) {
    const bytes = readFileSync(new URL('../../arctic-factory/scenes/' + scene + '.layout.json', import.meta.url));
    const env = { ancestor: older => older === commit, read: (_, path) => path.endsWith('.layout.json') ? bytes : Buffer.from('entrypoint') };
    assert.ok(allowed.scene.includes(scene));
    assert.ok(parameters.scene.enum.includes(scene));
    for (const camera of cameras) {
      assert.ok(allowed.camera.includes(camera));
      assert.ok(parameters.camera.enum.includes(camera));
      const ask = { ...request, parameters: { ...request.parameters, scene, camera } };
      assert.equal(resolveLandscape(ask, main, env).resolved.sceneCommit, commit);
    }
    const other = groups.find(([id]) => id !== scene)[1][0];
    assert.throws(() => resolveLandscape({ ...request, parameters: { ...request.parameters, scene, camera: other } }, main, env), /no camera/);
  }
});
