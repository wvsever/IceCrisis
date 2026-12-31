import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { partsOf, SCENERY } from './parts.js';
import { build, objectsPlugin, parseArguments, readObjects } from './preview.mjs';

const path = p => fileURLToPath(new URL(`../../../${p}`, import.meta.url)), sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const nothing = { models: {}, images: {}, errors: {}, files: {}, surfaces: {} }, everything = [...new Set(Object.keys(SCENERY).flatMap(partsOf))];

/** Small stand-ins for the Factory's output: every part is described with the houses. */
async function fixture(use, change = () => {}) {
  const folder = await mkdtemp(join(tmpdir(), 'harbour-'));
  try {
    const lods = [0, 1, 2].map(lod => ({ lod, geometricErrorMetres: lod })), parts = everything.map(part => ({ part, lods }));
    const about = Object.fromEntries([['AF-HOUSE-001', 'house', parts], ['AF-PROP-001', 'prop', []], ['AF-SHIP-001', 'ship', []], ['AF-PLATFORM-001', 'platform', []]].map(([id, name, own]) => [name, { id, parts: own, files: [{ path: `${id}/${name}.glb`, sha256: sha256(name) }] }]));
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

test('every thing in the plan of a landscape has a part', async () => {
  for (const [name, { view, parts, look }] of Object.entries(SCENERY)) {
    const source = `games/ice-race/src/view/${view}`, beside = path(source.replace('.ts', '-plan.ts')), plan = await import(pathToFileURL(existsSync(beside) ? beside : path(source.replace(/[^/]+$/, 'plan.ts'))).href);
    // The snow trail shares its sizes with the harbour and has things of its own, so there what stands on it counts.
    if (plan.isOwn) for (const { thing } of plan.SPOTS) assert.ok(plan.isOwn(thing) || parts[thing], `${name}: ${thing}`);
    else assert.deepEqual(Object.keys(plan.SIZES).sort(), Object.keys(parts).sort(), name);
    for (const thing of look?.sails ?? []) assert.ok(parts[thing], thing);
  }
});

test('only the import of the objects is replaced, and a build without it fails', async () => {
  for (const name of Object.keys(SCENERY)) {
    const plugin = objectsPlugin({ ...nothing, files: Object.fromEntries(everything.map(p => [p, []])) }), file = SCENERY[name].view, view = path(`games/ice-race/src/view/${file}`), objects = /from '(\.[\w./-]*-objects\.ts)'/.exec(await readFile(view, 'utf8'))?.[1];
    assert.ok(objects, file);
    assert.equal(await plugin.resolveId(objects, path('games/ice-race/src/view/world.ts')), undefined);
    assert.throws(() => plugin.generateBundle.call({ error: m => { throw new Error(m); } }), e => e.message.includes(file) && /no longer imports/.test(e.message));
    const id = await plugin.resolveId(objects, view), code = plugin.load(id);
    assert.match(code, /objects\.js"/); for (const thing of Object.keys(SCENERY[name].parts)) assert.ok(code.includes(`"${thing}"`));
    assert.equal(plugin.load(view), undefined);
  }
});

test('the trials are turned on', () => assert.match(JSON.stringify(objectsPlugin(nothing).config()), /VITE_ICE_RACE_TRIALS/));
