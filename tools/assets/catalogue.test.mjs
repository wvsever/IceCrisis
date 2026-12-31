import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROOT, differences, find, readIndex } from './catalogue.mjs';
import { buildIndex } from './sources.mjs';

const REGISTER = 'games/arctic-leap/docs/owner-approved-models.md', FISH = 'games/arctic-leap/game/public/models/arctic-fish';
const STAGE = 'games/arctic-leap/development/assets/polar-bear-cub/manifest.json', RACE = 'games/ice-race/vite.config.ts';
/** The index as it would be if one file had other content. */
const withChange = (path, change) => buildIndex(ROOT, (p) => { const data = readFileSync(join(ROOT, p)); return p === path ? Buffer.from(change(data)) : data; });
const replace = (from, to) => (data) => { const text = data.toString('utf8'); assert.ok(text.includes(from)); return text.replace(from, to); };
const flip = (data) => { const copy = Buffer.from(data); copy[copy.length - 1] ^= 1; return copy; };

test('the index agrees with the inventories', () => assert.deepEqual(differences(readIndex(), buildIndex(ROOT)), []));

test('every file of the approved register is in the index with the same hash and revision', () => {
  const index = readIndex(), rows = readFileSync(join(ROOT, REGISTER), 'utf8').split('\n').filter((l) => /^\| `/.test(l)).map((l) => [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]));
  assert.equal(rows.length, 13);
  for (const [name, hash, revision = null] of rows) {
    const approved = find(index, name.split('.')[0]).revisions.filter((r) => r.ownerApproved && r.source === REGISTER);
    assert.deepEqual(approved.map((r) => [r.revision, r.files[0].path.split('/').pop(), r.files[0].sha256]), [[revision, name, hash]]);
  }
  assert.equal(index.assets.flatMap((a) => a.revisions).filter((r) => r.ownerApproved && r.source === REGISTER).length, rows.length);
});

test('a changed byte in an approved or a development model is refused', () => {
  assert.throws(() => withChange(`${FISH}.glb`, flip), /arctic-fish\.glb: has SHA-256 .* its inventory says/);
  const frost = find(readIndex(), 'polar-bear-cub'), files = frost.revisions.find((r) => r.revision === frost.stages.DEV).files;
  for (const { path } of files) assert.throws(() => withChange(path, flip), /its inventory says/);
});

test('changed levels, which no inventory gives a hash, show up as a difference', () => {
  assert.deepEqual(differences(readIndex(), withChange(`${FISH}.levels`, flip)), ['arctic-fish: differs from its inventory']);
});

test('a change in an inventory shows up', () => {
  assert.throws(() => withChange(REGISTER, (d) => d.toString().replace(/^\| `ice-floe-e.*\n/m, '')), /ice-floe-e/);
  assert.throws(() => withChange(STAGE, replace('e2b7ec16', 'f2b7ec16')), /no record of the chosen revision/);
  assert.deepEqual(differences(readIndex(), withChange(STAGE, replace('e2b7ec1689c2fe05ddf0c4c14af29b432ba9a34bcf201d95e37883db7dc19de9', '51af657afaad8ab5760dc554696909d59b331854398c84f97a3f0104eb1f588d'))), ['polar-bear-cub: differs from its inventory']);
  assert.deepEqual(differences(readIndex(), withChange('arctic-factory/contracts/catalogue.json', replace('AF-CAVE-002', 'AF-CAVE-009'))), ['AF-CAVE-002: is no longer in any inventory', 'AF-CAVE-009: is missing from the index']);
});

test('a change in what a game uses shows up, and a list that cannot be read is an error', () => {
  assert.deepEqual(differences(readIndex(), withChange(RACE, replace("'iceberg.glb', ", ''))), ['iceberg: differs from its inventory']);
  assert.throws(() => withChange(RACE, replace("'iceberg.glb'", "'walrus.glb'")), /ice-race uses walrus/);
  assert.throws(() => withChange(RACE, replace('const MODELS', 'const THINGS')), /no list MODELS/);
});

test('the assets of Last Ice are listed with licence and origin', () => {
  const own = readIndex().assets.filter((a) => a.maker === 'last-ice'), count = (kind) => own.filter((a) => a.kind === kind).length;
  assert.deepEqual([count('material'), count('light'), count('model')], [14, 2, 27]);
  for (const { id, revisions: [r] } of own) assert.ok(r.licence === 'CC0 1.0' && /^https:\/\/(ambientcg|polyhaven)\.com\/a\//.test(r.origin) && r.files.length === (id.includes('/photos/') ? 3 : 1), id);
  assert.throws(() => withChange('games/last-ice/public/CREDITS.md', (d) => d.toString().replace(/^\| `props\/rack.*\n/m, '')), /props\/rack\.glb: not in/);
});

test('the registry of stages shows up, and a revoked nomination or revision leaves', () => {
  const REGISTRY = 'arctic-factory/contracts/registry.json', fish = find(readIndex(), 'arctic-fish'), { TST } = fish.stages, date = { reason: 'test', revokedOn: '2026-12-31' };
  assert.ok(TST); assert.equal(fish.revisions.find((r) => r.revision === TST).stage, 'TST'); assert.equal(find(readIndex(), 'arctic-engine/core').kind, 'engine-module');
  const revoke = (make) => find(withChange(REGISTRY, (d) => { const registry = JSON.parse(d); registry.revocations.push({ ...make(registry), ...date }); return JSON.stringify(registry); }), 'arctic-fish');
  assert.deepEqual(revoke((r) => ({ type: 'stage-receipt', receiptId: r.stageReceipts.find((s) => s.subject.assetId === 'arctic-fish').receiptId })).stages, { DEV: TST, TST: null, PRD: null });
  assert.equal(revoke(() => ({ type: 'revision', assetId: 'arctic-fish', revision: TST })).revisions.length, 1);
});

test('an unknown ID is an error', () => assert.throws(() => find(readIndex(), 'walrus'), /walrus: not in the catalogue/));
