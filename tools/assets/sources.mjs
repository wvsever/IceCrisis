/**
 * Builds the index of all assets from the inventories that exist. It reads them and never writes to them: an ID, revision, hash or
 * approval is changed in its own inventory, and the index follows. An inventory that no longer has the expected form is an error.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const LEAP = 'games/arctic-leap', PUBLIC = `${LEAP}/game/public`, BEAR = 'polar-bear-cub';
const FACTORY = '3d-factory/manifest.json', APPROVED = `${LEAP}/docs/owner-approved-models.md`;
const CREDITS = 'games/last-ice/public/CREDITS.md', ARTWORK = 'manifest.json';
const LANES = { DEV: 'development', TST: 'test', PRD: 'production' };
const CATALOGUE = 'arctic-factory/contracts/catalogue.json', REGISTRY = 'arctic-factory/contracts/registry.json';
/** Where each game says which models it takes: IDs with an exact revision. */
const USES = {
  'arctic-leap': [`${LEAP}/game/models.ts`, 'MODELS'],
  'ice-race': ['games/ice-race/models.ts', 'MODELS'],
  'bear-left-rally': ['games/bear-left-rally/models.ts', 'MODELS'],
  'charge-rage': ['games/charge-rage/models.ts', 'MODELS'],
  'last-ice': ['games/last-ice/models.ts', 'MODELS'],
  'last-bear-standing': ['games/last-bear-standing/models.ts', 'MODELS'],
  'arctic-rescue': ['games/arctic-rescue/models.ts', 'MODELS'],
};
/** Categories of the Arctic Factory that are not models. */
const KINDS = { 'AF-11': 'material', 'AF-12': 'light', 'AF-13': 'scene' };

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const need = (condition, message) => { if (!condition) throw new Error(message); };

/** `open` gives the bytes at a path in the repository; tests put another file in its place. */
export function buildIndex(root, open = (path) => readFileSync(join(root, path))) {
  const read = (path) => { try { return open(path); } catch { throw new Error(`${path}: cannot be read`); } };
  const text = (path) => read(path).toString('utf8'), json = (path) => JSON.parse(text(path));
  /** A file as it is now. With `expected`, the hash from its inventory, other bytes are an error. */
  const file = (role, path, expected) => {
    const data = read(path), hash = sha256(data);
    need(!expected || hash === expected, `${path}: has SHA-256 ${hash}, its inventory says ${expected}`);
    return { role, path, bytes: data.length, sha256: hash };
  };

  const assets = new Map();
  const add = (asset) => { need(!assets.has(asset.id), `${asset.id}: two assets with this ID`); assets.set(asset.id, { ...asset, revisions: [] }); };

  // 1. The inventory of the 3D Factory: IDs and kinds.
  for (const { id, category, kind } of json(FACTORY).assets) add({ id, maker: '3d-factory', kind, category, state: 'producer', source: FACTORY });

  // 2. The register of files that the owner approved: hashes, revisions, and who uses them.
  const uses = Object.entries(USES).map(([game, [path, name]]) => {
    const [, pins] = new RegExp(`\\b${name} = \\{([^}]*)\\}`).exec(text(path)) ?? [];
    need(pins, `${path}: no list ${name}, from which the index reads what ${game} uses`);
    const models = [...pins.matchAll(/([\w-]+)'?: '([0-9a-f]{64})'/g)].map(([, id, revision]) => ({ id, revision }));
    need(models.length && models.length === pins.split(':').length - 1, `${path}: ${name} has a line that is not an ID with a revision of 64 hexadecimal digits`);
    return { game, path, models };
  });
  const register = text(APPROVED), rows = [...register.matchAll(/^\| `([\w-]+)\.(\w+)` \| `([0-9a-f]{64})` \|(?: `([0-9a-f]{64})` \|)?$/gm)];
  need(register.includes('Original procedural work'), `${APPROVED}: no longer says where the files come from`);
  const approved = { stage: 'DEV', ownerApproved: true, licence: 'Original procedural work of this repository', source: APPROVED };
  for (const [, id, type, hash, revision = null] of rows) {
    if (type === 'glb') {
      need(assets.get(id)?.kind === 'model', `${APPROVED}: ${id} is not a model in ${FACTORY}`); need(revision, `${APPROVED}: ${id} has no revision`);
      assets.get(id).revisions.push({
        revision, ...approved, levels: 'index-lists',
        files: [file('model', `${PUBLIC}/models/${id}.glb`, hash), file('levels', `${PUBLIC}/models/${id}.levels`)],
        consumers: [],
      });
    } else {
      add({ id, maker: 'arctic-factory', kind: 'picture', category: 'backdrops', state: 'producer', source: APPROVED });
      assets.get(id).revisions.push({ revision, ...approved, levels: null, files: [file('picture', `${PUBLIC}/backdrops/${id}.${type}`, hash)], consumers: [{ game: 'arctic-leap', build: 'ordinary' }] });
    }
  }
  const listed = new Set([...assets.values()].flatMap((a) => a.revisions.flatMap((r) => r.files.map((f) => f.path))));
  for (const folder of ['models', 'backdrops']) for (const name of readdirSync(join(root, PUBLIC, folder))) need(listed.has(`${PUBLIC}/${folder}/${name}`), `${PUBLIC}/${folder}/${name}: not in ${APPROVED}`);

  // 3. The stage records of the bear. A record is checked against its files here; `polar_bear_stages.cjs` checks it against its commit.
  const bear = assets.get(BEAR), lane = (stage) => `${LEAP}/${LANES[stage]}/assets/${BEAR}`; need(bear, `${FACTORY}: no ${BEAR}`);
  bear.stages = Object.fromEntries(Object.keys(LANES).map((stage) => [stage, json(`${lane(stage)}/manifest.json`).revision]));
  for (const stage of ['TST', 'PRD']) need(bear.stages[stage] === null, `${lane(stage)}: has a revision now; teach the index to read its record`);
  for (const folder of readdirSync(join(root, lane('DEV'), 'integration')).sort()) {
    const path = `${lane('DEV')}/integration/${folder}/stage.json`;
    if (!existsSync(join(root, path))) continue; // a folder with files, which a record elsewhere names
    const record = json(path);
    need(record.revision === folder && record.id === BEAR, `${path}: is about another revision`);
    const levels = record.dependencies.find((d) => d.path.endsWith('/model.levels'));
    bear.revisions.push({
      revision: folder, stage: record.stage, ownerApproved: false, licence: record.license, source: path, levels: levels ? 'index-lists' : null,
      files: [file('master', record.source.path, record.source.sha256), file('model', record.runtime.path, record.runtime.sha256), ...(levels ? [file('levels', levels.path, levels.sha256)] : [])],
      consumers: bear.stages.DEV === folder ? [{ game: 'arctic-leap', build: 'development' }] : [],
    });
  }
  need(bear.revisions.some((r) => r.revision === bear.stages.DEV), `${lane('DEV')}: no record of the chosen revision ${bear.stages.DEV}`);

  // 4. The catalogue of the Arctic Factory. Its revisions are generated and not in Git, so there are no files to list.
  for (const { id, category, target, status } of json(CATALOGUE).entries) add({ id, maker: 'arctic-factory', kind: KINDS[category] ?? 'model', category, title: target, state: status, source: CATALOGUE });
  // Its registry holds the stages of every maker. Whether the files are right at their own commits is checked by `af_contracts verify-registry`.
  const registry = json(REGISTRY), revoked = new Set(registry.revocations.map((r) => r.receiptId ?? `${r.assetId} ${r.revision}`));
  for (const { assetId: id, revision } of registry.entries) {
    need(!id.startsWith('AF-'), `${REGISTRY}: has a revision of ${id} now; teach the index to read it`);
    if (revoked.has(`${id} ${revision}`)) continue;
    const engine = id.startsWith('arctic-engine/'), nominated = registry.stageReceipts.some((r) => r.subject.assetId === id && r.subject.revision === revision && !revoked.has(r.receiptId));
    const known = assets.get(id)?.revisions.find((r) => r.revision === revision);
    if (known) { if (nominated) { known.stage = 'TST'; assets.get(id).stages.TST = revision; } continue; } // a record of the bear, read above
    const source = `${engine ? 'arctic-engine/development' : '3d-factory/development/assets'}/${id.replace('arctic-engine/', '')}/${revision}/descriptor.json`, record = json(source);
    need(record.assetId === id && record.revision === revision, `${source}: is about another revision`);
    if (engine && !assets.has(id)) add({ id, maker: 'arctic-engine', kind: 'engine-module', category: 'engine', title: record.title, state: 'available', source: REGISTRY });
    const asset = assets.get(id); need(asset, `${REGISTRY}: ${id} is not in ${FACTORY}`);
    const model = record.files.find((f) => f.role === 'runtime-glb'), shipped = asset.revisions.find((r) => r.ownerApproved && r.files[0].sha256 === model?.sha256);
    // The stage records of the bear say which of its revisions is chosen; its entries here are further revisions.
    if (id !== BEAR || nominated) asset.stages = { DEV: revision, TST: nominated ? revision : asset.stages?.TST ?? null, PRD: null };
    asset.revisions.push({
      revision, stage: nominated ? 'TST' : 'DEV', ownerApproved: Boolean(shipped), licence: record.licence?.name ?? null, source, levels: record.files.some((f) => f.role === 'levels') ? 'index-lists' : null,
      files: record.files.map(({ role, path, bytes, sha256: hash, commit }) => ({ role, path, bytes, sha256: hash, commit })),
      needs: record.dependencies.map((d) => ({ id: d.assetId, revision: d.revision })),
      consumers: engine ? record.consumers.map((user) => ({ game: user.replace(/^games\//, ''), build: 'ordinary' })) : [],
    });
  }

  // Who uses what.
  for (const { game, path, models } of uses) for (const { id, revision } of models) {
    const used = assets.get(id)?.revisions.find((r) => r.revision === revision);
    need(used, `${path}: ${game} uses ${id} at revision ${revision}, which no inventory has`);
    used.consumers.push({ game, build: 'ordinary' });
  }
  // What is in use, and all that it needs, has to exist and may not be revoked.
  const sound = (id, revision, user, seen) => {
    const name = `${id} ${revision}`; if (seen.has(name)) return; seen.add(name);
    need(!revoked.has(name), `${user} uses ${id} at revision ${revision}, which is revoked in ${REGISTRY}`);
    const found = assets.get(id)?.revisions.find((r) => r.revision === revision);
    need(found, `${user} needs ${id} at revision ${revision}, which no inventory has`);
    for (const n of found.needs ?? []) sound(n.id, n.revision, `${user}, through ${id},`, seen);
  };
  for (const { id, revisions } of assets.values()) for (const r of revisions) for (const { game } of r.consumers) sound(id, r.revision, game, new Set());

  // 5. The CC0 photographs and props of Last Ice. A name there is a folder and a name, and a photograph is three pictures.
  const credits = text(CREDITS), folder = 'games/last-ice/public', found = new Set(['CREDITS.md']); need(credits.includes('released under CC0 1.0'), `${CREDITS}: no longer says CC0 1.0`);
  const parts = { photos: ['material', ['color', 'normal', 'arm'].map((role) => [role, `-${role}.webp`])], sky: ['light', [['picture', '.webp']]], props: ['model', [['model', '.glb']]] };
  for (const [, group, name, title, origin] of credits.matchAll(/^\| `(\w+)\/([\w-]+)` \| \[([^\]]+)\]\((https:[^)]+)\)/gm)) {
    need(Object.hasOwn(parts, group), `${CREDITS}: ${group}/${name} is of an unknown kind`); const [kind, files] = parts[group], id = `last-ice/${group}/${name}`;
    add({ id, maker: 'last-ice', kind, category: group, title, state: 'available', source: CREDITS });
    for (const [, end] of files) found.add(`${group}/${name}${end}`);
    assets.get(id).revisions.push({
      revision: null, stage: 'DEV', ownerApproved: false, licence: 'CC0 1.0', origin, source: CREDITS, levels: null,
      files: files.map(([role, end]) => file(role, `${folder}/${group}/${name}${end}`)), consumers: [{ game: 'last-ice', build: 'ordinary' }],
    });
  }
  // The ice that the Ice Factory makes for this game alone stands in a table of its own there, with its hash and the tool that makes it.
  for (const [, name, hash, title, source] of credits.matchAll(/^\| `ice\/([\w-]+)` \| `(\w{64})` \| ([^|]+) \| \[[^\]]+\]\(\.\.\/\.\.\/\.\.\/([^)]+)\)/gm)) {
    const id = `last-ice/ice/${name}`, path = `${folder}/ice/${name}.glb`; read(source); found.add(`ice/${name}.glb`); add({ id, maker: 'arctic-factory', kind: 'model', category: 'ice', title, state: 'available', source: CREDITS });
    assets.get(id).revisions.push({ revision: hash, stage: 'DEV', ownerApproved: false, licence: 'Original procedural work of this repository', source: CREDITS, levels: null, files: [file('model', path, hash)], consumers: [{ game: 'last-ice', build: 'ordinary' }] });
  }
  for (const name of readdirSync(join(root, folder), { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => relative(join(root, folder), join(e.parentPath, e.name)).split(sep).join('/'))) need(found.has(name), `${folder}/${name}: not in ${CREDITS}`);

  // 6. The 2D artwork has its own manifest, rules and approval. This is a pointer and nothing more.
  json(ARTWORK); add({ id: 'ice-crisis-2d', maker: 'ice-crisis-2d', kind: 'family', category: '2d-artwork', title: 'Artwork of Ice Crisis 2.3, see docs/artwork/agent-guide.md', state: 'elsewhere', source: ARTWORK });

  for (const asset of assets.values()) if (asset.revisions.length) asset.state = 'available';
  return { schemaVersion: 1, kind: 'asset-index', assets: [...assets.values()] };
}
