import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PARTS } from './parts.js';
import { build, objectsPlugin, parseArguments, readObjects } from './preview.mjs';

const path = p => fileURLToPath(new URL(`../../../${p}`, import.meta.url)), sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const nothing = { models: {}, images: {}, errors: {}, surfaces: {} };

/** Small stand-ins for the Factory's output: every part is described with the houses. */
async function fixture(use, change = () => {}) {
  const folder = await mkdtemp(join(tmpdir(), 'harbour-'));
  try {
    const lods = [0, 1, 2].map(lod => ({ lod, geometricErrorMetres: lod })), parts = [...new Set(Object.values(PARTS).flat())].map(part => ({ part, lods }));
    const about = Object.fromEntries([['AF-HOUSE-001', 'house', parts], ['AF-PROP-001', 'prop', []], ['AF-SHIP-001', 'ship', []]].map(([id, name, own]) => [name, { id, parts: own, files: [{ path: `${id}/${name}.glb`, sha256: sha256(name) }] }]));
    change(about);
    for (const [name, { id, ...rest }] of Object.entries(about)) { await mkdir(join(folder, id)); await writeFile(join(folder, id, `${name}.glb`), name); await writeFile(join(folder, id, `${name}.json`), JSON.stringify(rest)); }
    await writeFile(join(folder, 'a.png'), 'a'); await writeFile(join(folder, 'materials.json'), JSON.stringify({ materials: [{ maps: { baseColor: { path: 'a.png', sha256: sha256('a') } } }] }));
    return await use(folder);
  } finally { await rm(folder, { recursive: true, force: true }); }
}

test('review-only content cannot be built inside the repository', () => {
  const given = ['--objects', 'o', '--surfaces', 's'];
  assert.throws(() => parseArguments([...given, '--out', path('games/ice-race/dist')]), /outside the repository/);
  assert.equal(parseArguments([...given, '--out', join(tmpdir(), 'x'), '--serve']).serve, true);
  for (const bad of [[], given, [...given, '--out', tmpdir(), '--port', '80'], ['--what', 'x']]) assert.throws(() => parseArguments(bad));
});

test('objects are used only when they are the described ones, with every part', async () => {
  await fixture(async f => { const found = await readObjects(f, f); assert.deepEqual(found.errors.church, [0, 1, 2]); assert.equal(found.images['a.png'].toString(), 'a'); });
  await fixture(f => assert.rejects(readObjects(f, f), /not the file/), about => { about.ship.files[0].sha256 = sha256('other'); });
  await fixture(f => assert.rejects(readObjects(f, f), /no church/), about => { about.house.parts = about.house.parts.filter(p => p.part !== 'church'); });
});

test('a folder with other files is never emptied', () => fixture(f => assert.rejects(build({ objects: f, surfaces: f, out: f }), /not an earlier preview/)));

test('every thing in the plan of the harbour has a part', async () => {
  const plan = await readFile(path('games/ice-race/src/view/harbour-plan.ts'), 'utf8'), sizes = /export const SIZES = \{([\s\S]*?)\} as const/.exec(plan)[1];
  assert.deepEqual([...sizes.matchAll(/'?([\w-]+)'?: \[/g)].map(m => m[1]).sort(), Object.keys(PARTS).sort());
});

test('only the import in harbour.ts is replaced, and a build without it fails', async () => {
  const plugin = objectsPlugin(nothing), harbour = path('games/ice-race/src/view/harbour.ts');
  assert.match(await readFile(harbour, 'utf8'), /from '\.\/harbour-objects\.ts'/);
  assert.equal(await plugin.resolveId('./harbour-objects.ts', path('games/ice-race/src/view/world.ts')), undefined);
  assert.throws(() => plugin.generateBundle.call({ error: m => { throw new Error(m); } }), /no longer imports/);
  assert.match(await plugin.resolveId('./harbour-objects.ts', harbour), /objects\.js$/);
});
