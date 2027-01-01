import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveGames } from './games-capture-cli.mjs';

const main = 'a'.repeat(40), commit = 'b'.repeat(40);
const views = { size: '1280x720', parts: { 'last-bear-standing': { folder: 'games/last-bear-standing', pictures: 8 } } };
const request = { operation: 'games.capture', baseCommit: commit, parameters: { part: 'last-bear-standing' } };
const world = (without = '') => ({ ancestor: older => older === commit,
  read: (_, path) => { if (path === without) throw Error('missing'); return Buffer.from(JSON.stringify(views)); } });

test('names the commit and the exact list of views', () => {
  const { resolved } = resolveGames(request, main, world());
  assert.equal(resolved.gameCommit, commit);
  assert.match(resolved.viewsSha256, /^[0-9a-f]{64}$/);
});
test('refuses what does not exist at that commit', () => {
  assert.throws(() => resolveGames({ ...request, parameters: { part: 'constructor' } }, main, world()), /no part/);
  assert.throws(() => resolveGames({ ...request, baseCommit: main }, main, world()), /not on main/);
  assert.throws(() => resolveGames(request, main, world('arctic-engine/e2e/pictures.ts')), /missing/);
});
test('the registry and the workflow offer the parts that exist', () => {
  const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
  const parts = Object.keys(JSON.parse(read('docs/programme/baselines/views.json')).parts);
  assert.deepEqual(JSON.parse(read('remote-factory/contracts/operations.json')).operations['games.capture'].parameters.part, parts);
  assert.ok(read('.github/workflows/remote-factory-games.yml').includes(`options: [${parts.join(', ')}]`));
});
