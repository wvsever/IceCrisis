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

test('expanded fixed review views agree across registry, request schema, workflow and real layouts', () => {
  const registry = JSON.parse(readFileSync(new URL('../contracts/operations.json', import.meta.url)));
  const allowed = registry.operations['landscape.capture'];
  const schema = JSON.parse(readFileSync(new URL('../contracts/request.schema.json', import.meta.url)));
  const findLandscape = value => {
    if (!value || typeof value !== 'object') return undefined;
    if (value.properties?.operation?.const === 'landscape.capture' && value.properties?.parameters?.properties?.camera) return value;
    return Object.values(value).map(findLandscape).find(Boolean);
  };
  const parameters = findLandscape(schema).properties.parameters.properties;
  const workflow = readFileSync(new URL('../../.github/workflows/remote-factory-landscape.yml', import.meta.url), 'utf8');
  assert.deepEqual(parameters.scene.enum, allowed.parameters.scene);
  assert.deepEqual(parameters.camera.enum, allowed.parameters.camera);
  assert.deepEqual(parameters.lighting.enum, allowed.parameters.lighting);
  const choices = [...workflow.matchAll(/^        options: \[([^\]]+)\]$/gm)].map(m => m[1].split(', '));
  assert.deepEqual(choices[0], allowed.parameters.scene);
  assert.deepEqual(choices[1], allowed.parameters.camera);
  assert.deepEqual(new Set(choices[2]), new Set(allowed.parameters.lighting));
  assert.equal(allowed.expectedCaseCount, 1);
  assert.equal(allowed.budget.minutes, 20);
  assert.equal(allowed.budget.bytes, 20000000);
  const groups = {
  "AF-LANDSCAPE-004": [
    "bay-bears",
    "bay-play",
    "bay-castle",
    "bay-arch",
    "bay-overview"
  ],
  "AF-LANDSCAPE-005": [
    "home-ice",
    "home-far",
    "home-ridge",
    "home-yard",
    "home-sea",
    "home-overview",
    "home-east",
    "home-office",
    "home-camp"
  ],
  "AF-LANDSCAPE-008": [
    "harbour-overview",
    "harbour-boat",
    "supply-quay-deck",
    "fishing-quay",
    "foot-bridge",
    "south-cove",
    "village"
  ],
  "AF-LANDSCAPE-006": [
    "office-west",
    "office-roof",
    "office-entry",
    "office-basement",
    "office-garage"
  ]
};
  for (const [scene, cameras] of Object.entries(groups)) {
    const bytes = readFileSync(new URL('../../arctic-factory/scenes/' + scene + '.layout.json', import.meta.url));
    const env = { ancestor: older => older === commit, read: (_, path) => path.endsWith('.layout.json') ? bytes : Buffer.from('entrypoint') };
    assert.ok(allowed.parameters.scene.includes(scene));
    for (const camera of cameras) {
      assert.ok(allowed.parameters.camera.includes(camera));
      if (scene !== 'AF-LANDSCAPE-006') assert.ok(workflow.includes(scene + ':' + camera + ':*'));
      for (const lighting of allowed.parameters.lighting) {
        const ask = { ...request, parameters: { ...request.parameters, scene, camera, lighting } };
        assert.equal(resolveLandscape(ask, main, env).resolved.sceneCommit, commit);
      }
    }
    const ask = { ...request, parameters: { ...request.parameters, scene, camera: 'fjord-overview' } };
    assert.throws(() => resolveLandscape(ask, main, env), /no camera/);
  }
});

test('fixed profiles resolve only against their own committed layout and registry', () => {
  const registryBytes = readFileSync(new URL('../contracts/operations.json', import.meta.url));
  const profiles = JSON.parse(registryBytes).operations['landscape.capture'].fixedCameraProfiles;
  const schema = JSON.parse(readFileSync(new URL('../contracts/request.schema.json', import.meta.url)));
  const workflow = readFileSync(new URL('../../.github/workflows/remote-factory-landscape.yml', import.meta.url), 'utf8');
  for (const [camera, profile] of Object.entries(profiles)) {
    const bytes = readFileSync(new URL('../../arctic-factory/scenes/' + profile.scene + '.layout.json', import.meta.url));
    const env = { ancestor: older => older === commit, read: (_, path) => path.endsWith('.layout.json') ? bytes :
      path.endsWith('operations.json') ? registryBytes : Buffer.from('entrypoint') };
    const ask = { ...request, parameters: { ...request.parameters, scene: profile.scene, camera } };
    const result = resolveLandscape(ask, main, env).resolved;
    assert.match(result.casesSha256, /^[0-9a-f]{64}$/);
    assert.ok(JSON.stringify(schema).includes('"' + camera + '"'));
    assert.ok(workflow.includes(camera));
    assert.throws(() => resolveLandscape(ask, main, { ...env, read: (_, path) => path.endsWith('operations.json') ?
      Buffer.from('{"operations":{"landscape.capture":{}}}') : env.read(_, path) }), /no fixed camera profile/);
    const broken = JSON.parse(bytes);
    broken.cameras = broken.cameras.filter(c => c.id !== profile.cameras[0]);
    assert.throws(() => resolveLandscape(ask, main, { ...env, read: (_, path) => path.endsWith('.layout.json') ?
      Buffer.from(JSON.stringify(broken)) : env.read(_, path) }), /no camera/);
  }
});

test('CPU Cycles pilot permits only fixed views at an enabled commit', () => {
  const registry = readFileSync(new URL('../contracts/operations.json', import.meta.url));
  const scene = 'AF-LANDSCAPE-006';
  const bytes = readFileSync(new URL('../../arctic-factory/scenes/' + scene + '.layout.json', import.meta.url));
  const env = { ancestor: older => older === commit, read: (_, path) => path.endsWith('.layout.json') ? bytes :
    path.endsWith('operations.json') ? registry : Buffer.from('entrypoint') };
  const ask = { ...request, parameters: { ...request.parameters, scene, camera: 'office-front', backend: 'cycles' } };
  assert.equal(resolveLandscape(ask, main, env).resolved.sceneCommit, commit);
  assert.throws(() => resolveLandscape({ ...ask, parameters: { ...ask.parameters, camera: 'office-west' } }, main, env), /no CPU Cycles preview/);
});
