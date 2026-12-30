// A playable, local-only build of Arctic Leap with a prerendered backdrop. Nothing in games/ is changed or written.
// Usage: node preview.mjs --panorama DIR --out DIR [--serve] [--port 4181]     (after `npm ci` in games/arctic-leap/game)
import { createHash } from 'node:crypto';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), REPOSITORY = resolve(HERE, '../../..'), GAME = join(REPOSITORY, 'games/arctic-leap/game');
const SHARPNESS = join(GAME, 'src/rendering/sharpness.ts'), MEASURED = /measured\(time: number, now: number\): boolean \{/;
const BACKDROP = join(HERE, 'backdrop.js'), SCENERY = join(GAME, 'src/rendering/scenery.ts'), VIRTUAL = '\0backdrop-settings';
const posix = path => path.split(sep).join('/');

export function parseArguments(argv) {
  const o = { port: 4181, serve: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--serve') { o.serve = true; continue; }
    const name = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !['panorama', 'out', 'port'].includes(name) || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete argument ${argv[i]}`);
    o[name] = name === 'port' ? Number(argv[++i]) : resolve(argv[++i]);
  }
  if (!o.panorama || !o.out) throw new Error('--panorama and --out are required');
  if (!Number.isInteger(o.port) || o.port < 1024 || o.port > 65535) throw new Error('--port must lie between 1024 and 65535');
  if (`${o.out}${sep}`.startsWith(join(REPOSITORY, sep))) throw new Error('--out must lie outside the repository: the build holds review-only content');
  return o;
}

/** Reads a panorama and proves that its files are the ones its receipt names. */
export async function readPanorama(folder) {
  const receipt = JSON.parse(await readFile(join(folder, 'panorama.json'), 'utf8'));
  if (receipt.schemaVersion !== 1 || receipt.kind !== 'panorama' || receipt.stage !== 'DEV') throw new Error('Not a DEV panorama');
  const files = {};
  for (const name of ['colour.webp', 'data.png']) {
    files[name] = await readFile(join(folder, name));
    if (createHash('sha256').update(files[name]).digest('hex') !== receipt.files?.[name]?.sha256) throw new Error(`${name} is not the file in panorama.json`);
  }
  return { receipt, files };
}

/** Puts backdrop.js in the place of the module that paints the land, for scenery.ts only. */
export function backdropPlugin({ receipt, files }) {
  let replaced = 0, pinned = 0;
  return {
    name: 'backdrop-preview', enforce: 'pre',
    async resolveId(source, importer) {
      const from = posix(importer ?? '').split('?')[0];
      if (source === './panorama' && from === posix(SCENERY)) { replaced++; return posix(BACKDROP); }
      if (source === 'virtual:backdrop') return VIRTUAL;
      if (from === posix(BACKDROP)) return this.resolve(source, posix(SCENERY), { skipSelf: true });
    },
    load(id) {
      if (id !== VIRTUAL) return;
      const names = Object.fromEntries(Object.entries(files).map(([name, source]) => [name, this.emitFile({ type: 'asset', name: `backdrop-${name}`, source })]));
      const { reach, range, distanceMetresAt255, sunAzimuthDegrees } = receipt;
      return `export default { ...${JSON.stringify({ reach, range, distanceMetresAt255, sunAzimuthDegrees })}, colour: import.meta.ROLLUP_FILE_URL_${names['colour.webp']}, data: import.meta.ROLLUP_FILE_URL_${names['data.png']} };`;
    },
    /** ?fullsize holds the drawn size at 100%: otherwise a slower picture is only drawn smaller, and its time says nothing. */
    transform(code, id) {
      if (posix(id).split('?')[0] !== posix(SHARPNESS)) return;
      if (!MEASURED.test(code)) this.error('sharpness.ts has changed; the preview needs an update');
      pinned++;
      return { code: code.replace(MEASURED, "$& if (new URLSearchParams(location.search).has('fullsize')) return false;"), map: null };
    },
    transformIndexHtml: html => html.replace(/<title>[^<]*/, '$& - backdrop test, not a release'),
    generateBundle() { if (!replaced) this.error('scenery.ts no longer imports ./panorama; the preview needs an update'); if (!pinned) this.error('sharpness.ts was not found; the preview needs an update'); },
  };
}

export async function build({ panorama, out }) {
  const found = await readPanorama(panorama);
  await mkdir(out, { recursive: true });
  const present = await readdir(out);
  if (present.length && !present.includes('build-stage.json')) throw new Error(`${out} is not empty and is not an earlier preview`);
  const { build: run } = await vite();
  await run({ root: GAME, configFile: join(GAME, 'vite.config.ts'), logLevel: 'warn', plugins: [backdropPlugin(found)], build: { outDir: out, emptyOutDir: true } });
}

async function vite() {
  const require = createRequire(join(GAME, 'package.json'));
  try { return await import(pathToFileURL(require.resolve('vite')).href); }
  catch { throw new Error('Run `npm ci` in games/arctic-leap/game first'); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const o = parseArguments(process.argv.slice(2));
    await build(o);
    console.log(`Built ${o.out}`);
    if (o.serve) {
      const server = await (await vite()).preview({ root: GAME, configFile: false, base: './', build: { outDir: o.out }, preview: { host: 'localhost', port: o.port, strictPort: true } });
      console.log(`Play at http://localhost:${server.config.preview.port}/ and press L to switch the backdrop. Ctrl+C stops.`);
    }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
