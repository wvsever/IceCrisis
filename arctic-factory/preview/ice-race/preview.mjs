// A playable, local-only build of Ice Race with Factory objects, and with the courses that are on trial. Nothing in games/ is changed or written.
// Usage: node preview.mjs --objects DIR --surfaces DIR --out DIR [--serve] [--port 4182]     (after `npm ci` in games/ice-race)
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { partsOf, SCENERY } from './parts.js';

const HERE = dirname(fileURLToPath(import.meta.url)), REPOSITORY = resolve(HERE, '../../..'), GAME = join(REPOSITORY, 'games/ice-race');
const VIEW = join(GAME, 'src/view'), OBJECTS = join(HERE, 'objects.js'), VIRTUAL = '\0objects:';
const ASSETS = { 'AF-HOUSE-001': 'house', 'AF-PROP-001': 'prop', 'AF-SHIP-001': 'ship', 'AF-PLATFORM-001': 'platform' };
const posix = path => path.split(sep).join('/');

export function parseArguments(argv) {
  const o = { port: 4182, serve: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--serve') { o.serve = true; continue; }
    const name = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !['objects', 'surfaces', 'out', 'port'].includes(name) || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete argument ${argv[i]}`);
    o[name] = name === 'port' ? Number(argv[++i]) : resolve(argv[++i]);
  }
  if (!o.objects || !o.surfaces || !o.out) throw new Error('--objects, --surfaces and --out are required');
  if (!Number.isInteger(o.port) || o.port < 1024 || o.port > 65535) throw new Error('--port must lie between 1024 and 65535');
  if (`${o.out}${sep}`.startsWith(join(REPOSITORY, sep))) throw new Error('--out must lie outside the repository: the build holds review-only content');
  return o;
}

const proven = async (path, sha256) => {
  const bytes = await readFile(path);
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`${path} is not the file its description names`);
  return bytes;
};

/** Reads the objects and their surfaces, and proves that the files are the ones their descriptions name. */
export async function readObjects(objects, surfaces) {
  const models = {}, images = {}, errors = {}, files = {};
  for (const [id, name] of Object.entries(ASSETS)) {
    const about = JSON.parse(await readFile(join(objects, id, `${name}.json`), 'utf8'));
    for (const f of about.files) models[f.path] = await proven(join(objects, f.path), f.sha256);
    for (const { part, lods } of about.parts) files[part] = about.files.map(f => f.path), errors[part] = [...lods].sort((a, b) => a.lod - b.lod).map(l => l.geometricErrorMetres);
  }
  const table = JSON.parse(await readFile(join(surfaces, 'materials.json'), 'utf8'));
  for (const { maps } of table.materials) for (const { path, sha256 } of Object.values(maps)) images[path] = await proven(join(surfaces, path), sha256);
  for (const part of Object.keys(SCENERY).flatMap(partsOf)) if (errors[part]?.length !== 3) throw new Error(`There is no ${part} with three levels of detail`);
  return { models, images, errors, files, surfaces: table };
}

/** Puts objects.js in the place of the modules that make the things of each landscape in SCENERY, and turns the trials on. */
export function objectsPlugin({ models, images, errors, files, surfaces }) {
  const waiting = new Set(Object.keys(SCENERY)), sent = new Map();
  return {
    name: 'factory-objects-preview', enforce: 'pre',
    config: () => ({ define: { 'import.meta.env.VITE_ICE_RACE_TRIALS': '"1"' } }),
    async resolveId(source, importer) {
      const from = posix(importer ?? '').split('?')[0], name = /^\.[\w./-]*-objects\.ts$/.test(source) && Object.keys(SCENERY).find(n => from === posix(join(VIEW, SCENERY[n].view)));
      if (name) { waiting.delete(name); return VIRTUAL + name; }
      // The Factory's modules use the game's three.js: two copies would not know each other's nodes.
      if (/^three(\/|$)/.test(source) && from.startsWith(posix(join(REPOSITORY, 'arctic-factory', '/')))) return this.resolve(source, posix(join(VIEW, 'world.ts')), { skipSelf: true });
    },
    load(id) {
      if (!id.startsWith(VIRTUAL)) return;
      const name = id.slice(VIRTUAL.length), parts = partsOf(name);
      const url = (path, source) => { if (!sent.has(path)) sent.set(path, this.emitFile({ type: 'asset', name: path.replaceAll('/', '-'), source })); return `import.meta.ROLLUP_FILE_URL_${sent.get(path)}`; };
      const own = [...new Set(parts.flatMap(p => files[p]))], sizes = Object.fromEntries(parts.map(p => [p, errors[p]]));
      return `import { open } from ${JSON.stringify(posix(OBJECTS))};
export const openObjects = () => open({ models: [${own.map(p => url(p, models[p]))}], images: { ${Object.entries(images).map(([p, b]) => `${JSON.stringify(p)}: ${url(p, b)}`)} }, errors: ${JSON.stringify(sizes)}, surfaces: ${JSON.stringify(surfaces)} }, ${JSON.stringify(SCENERY[name].parts)}, ${JSON.stringify(SCENERY[name].look ?? {})});`;
    },
    transformIndexHtml: html => html.replace(/<title>[^<]*/, '$& - scenery test, not a release'),
    generateBundle() { if (waiting.size) this.error(`${[...waiting].map(n => SCENERY[n].view).join(', ')} no longer imports its objects; the preview needs an update`); },
  };
}

export async function build({ objects, surfaces, out }) {
  const found = await readObjects(objects, surfaces);
  await mkdir(out, { recursive: true });
  const present = await readdir(out);
  if (present.length && !(present.includes('index.html') && (await readFile(join(out, 'index.html'), 'utf8')).includes('scenery test, not a release'))) throw new Error(`${out} is not empty and is not an earlier preview`);
  const { build: run } = await vite();
  await run({ root: GAME, configFile: join(GAME, 'vite.config.ts'), logLevel: 'warn', plugins: [objectsPlugin(found)], build: { outDir: out, emptyOutDir: true } });
}

async function vite() {
  const require = createRequire(join(GAME, 'package.json'));
  try { return await import(pathToFileURL(require.resolve('vite')).href); }
  catch { throw new Error('Run `npm ci` in games/ice-race first'); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const o = parseArguments(process.argv.slice(2));
    await build(o);
    console.log(`Built ${o.out}`);
    if (o.serve) {
      const server = await (await vite()).preview({ root: GAME, configFile: false, base: './', build: { outDir: o.out }, preview: { host: 'localhost', port: o.port, strictPort: true } });
      const { runGame } = await import(pathToFileURL(join(GAME, 'server/game.ts')).href), { tryOut } = await import(pathToFileURL(join(GAME, 'src/sim/courses.ts')).href);
      tryOut();
      runGame(server.httpServer);
      console.log(`Play at http://localhost:${o.port}/ and choose ${Object.values(SCENERY).map(s => s.course).join(' or ')}. Ctrl+C stops.`);
    }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
