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
  const schema = JSON.parse(read('remote-factory/contracts/request.schema.json'));
  assert.deepEqual(schema.oneOf.find(b => b.properties.operation.const === 'games.capture').properties.parameters.properties.part.enum, parts);
  assert.ok(read('.github/workflows/remote-factory-games.yml').includes(`options: [${parts.join(', ')}]`));
});

test('pickup capture is restricted to eight fixed camera views', () => {
  const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
  const part = JSON.parse(read('docs/programme/baselines/views.json')).parts['charge-rage-pickup'];
  assert.equal(part.folder, 'games/charge-rage');
  assert.equal(part.pictures, 8);
  assert.deepEqual(part.names, ['truck.png', 'side.png', 'rear.png', 'rear-above.png', 'pickup-front.png', 'pickup-overhead.png', 'pickup-front-detail.png', 'pickup-wheel-detail.png']);
  assert.ok(part.run.includes('--backend=webgpu'));
  assert.ok(part.run.includes('--only=VIEWS'));
  assert.deepEqual(part.views.map((v) => v + '.png'), part.names);
  const script = read('games/charge-rage/e2e/check.mjs');
  for (const name of part.names) assert.ok(script.includes(`  ${name.replace('.png', '')}: () =>`) || script.includes(`  '${name.replace('.png', '')}': () =>`));
});

test('a part is divided into no more shares than it has views, and its script is told which', () => {
  const { parts } = JSON.parse(readFileSync(new URL('../../docs/programme/baselines/views.json', import.meta.url), 'utf8'));
  for (const [name, part] of Object.entries(parts)) {
    const told = JSON.stringify([part.env, part.run]).includes('VIEWS');
    assert.equal(told, Array.isArray(part.views), name);
    if (part.shares !== undefined) assert.ok(Number.isInteger(part.shares) && part.shares > 1 && part.shares <= part.views.length, name);
  }
});
