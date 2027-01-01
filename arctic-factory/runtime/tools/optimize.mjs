// Makes the small form of a package for games to load. The originals stay in the store; descriptors and revisions do not change.
// Usage: node tools/optimize.mjs --package PACKAGE --out SMALLER [--report FILE] [--load-mbit 100]
// --report writes sizes and largest errors as JSON; --load-mbit adds how long Chromium takes to load each form over such a line.
// Geometry: rounded to a fine grid, packed by meshoptimizer, then gzip. Pictures: lossless WebP with the same pixels.
// Files that the runtime never reads are left out and listed. The loader checks each delivered file as it checks an original.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { availableParallelism } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { DELIVERY_VERSION, loadScenePackage } from '../src/loader.js';
import { normalizeMaterials } from '../src/materials.js';
import { normalizeSurfaces } from '../src/structure.js';
import { compactGlb, gridExponent } from './compact-glb.mjs';
import { decodePng } from './png.mjs';

const arg = name => { const i = process.argv.indexOf(`--${name}`); if (i < 0 || !process.argv[i + 1]) throw new Error(`--${name} is required`); return process.argv[i + 1]; };
const option = name => (process.argv.includes(`--${name}`) ? arg(name) : null);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const version = async name => JSON.parse(await readFile(fileURLToPath(new URL(`../node_modules/${name}/package.json`, import.meta.url)), 'utf8')).version;

/** The pictures that the runtime asks for, by the same code that asks. Everything else that is a PNG can stay at home. */
function pictures(pkg) {
  const used = new Set();
  for (const [assetId, { files }] of pkg.assets) for (const f of files.values()) {
    const name = path => used.add(`${assetId}/${posix.join(posix.dirname(f.path), path)}`);
    if (f.role === 'material-table') {
      const json = pkg.json(f.bytes), surfaces = json.materials?.some?.(m => m.surfaceIndex !== undefined);
      for (const { maps } of surfaces ? normalizeSurfaces(json) : normalizeMaterials(json).values()) Object.values(maps).forEach(name);
    } else if (f.role === 'metadata') {
      const map = pkg.json(f.bytes).snowMap;
      if (map) used.add(map.path).add(map.ground.path);
    }
  }
  return used;
}

/** Lossless WebP with the pixels that the runtime gets from the PNG, or null where that is not smaller. */
async function compactPicture(png) {
  const { width, height, channels, depth, pixels } = decodePng(png, { deep: true });
  if (channels === 4) return null; // none today; colours under clear pixels would need care
  // The runtime reads 16-bit pictures through a canvas, which keeps the high byte of each value.
  const size = depth / 8, seen = size === 1 ? pixels : pixels.filter((_, i) => i % size === 0);
  const webp = await sharp(seen, { raw: { width, height, channels } }).webp({ lossless: true, effort: 4 }).toBuffer();
  const back = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
  if (back.info.width !== width || back.info.height !== height) throw new Error('WebP has another size');
  for (let i = 0; i < width * height; i++) for (let c = 0; c < 3; c++)
    if (back.data[i * back.info.channels + c] !== seen[i * channels + Math.min(c, channels - 1)]) throw new Error('WebP has other pixels');
  return webp.length < png.length ? { bytes: webp, report: depth === 16 ? { keptBits: 8 } : {} } : null;
}

/** Reads a package from disk through the loader that the games use, so everything is verified first. */
async function open(folder) {
  const server = createServer(async (request, response) => {
    try { response.end(await readFile(join(folder, decodeURIComponent(new URL(request.url, 'http://x').pathname)))); } catch { response.writeHead(404).end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try { return await loadScenePackage(`${origin}/`, { origin }); } finally { server.closeAllConnections(); server.close(); }
}

async function main() {
  const reportTo = option('report'), mbit = option('load-mbit');
  if (mbit !== null && !(Number(mbit) > 0)) throw new Error('--load-mbit must be a number above 0');
  const from = resolve(arg('package')), out = resolve(arg('out')), source = await readFile(join(from, 'af-package.json')), manifest = JSON.parse(source);
  if (manifest.delivery) throw new Error('This package is already the small form; start from the original');
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error(`Output directory is not empty: ${out}`);
  const pkg = await open(from), used = pictures(pkg), files = [], omitted = [], work = [];
  let before = 0, after = 0;
  const put = async (path, bytes) => { const to = join(out, path); await mkdir(dirname(to), { recursive: true }); await writeFile(to, bytes); after += bytes.length; };
  for (const [assetId, { revision, files: all }] of pkg.assets) {
    const dir = `${assetId}/${revision}`, models = [...all.values()].filter(f => f.mediaType === 'model/gltf-binary');
    await put(`${dir}/descriptor.json`, await readFile(join(from, dir, 'descriptor.json')));
    const grid = models.length ? gridExponent(models.map(f => f.bytes)) : null;
    for (const f of all.values()) work.push(async () => {
      const entry = { assetId, path: f.path, sourceSha256: f.sha256 }, stem = f.path.replace(/\.\w+$/, '');
      before += f.bytes.length;
      if (f.mediaType === 'model/gltf-binary') {
        const { bytes, report } = await compactGlb(f.bytes, grid), small = gzipSync(bytes, { level: 9 });
        // Not .gz: some servers would announce that as a compressed transfer, and the browser would unpack it before the check.
        const made = { ...entry, file: `${stem}.glbz`, bytes: small.length, sha256: sha256(small), mediaType: f.mediaType, encoding: 'gzip', unpackedBytes: bytes.length, gridMetres: 2 ** grid, ...report };
        files.push(made); await put(`${dir}/${made.file}`, small); return;
      }
      if (f.mediaType === 'image/png') {
        if (!used.has(`${assetId}/${f.path}`)) { omitted.push(entry); return; }
        const picture = await compactPicture(Buffer.from(f.bytes));
        if (picture) {
          const made = { ...entry, file: `${stem}.webp`, bytes: picture.bytes.length, sha256: sha256(picture.bytes), mediaType: 'image/webp', ...picture.report };
          files.push(made); await put(`${dir}/${made.file}`, picture.bytes); return;
        }
      }
      await put(`${dir}/${f.path}`, f.bytes);
    });
  }
  // sharp packs pictures on threads of its own, so a few at a time keep them busy.
  await Promise.all(Array.from({ length: availableParallelism() }, async () => { while (work.length) await work.shift()(); }));
  const order = (a, b) => (`${a.assetId}/${a.path}` < `${b.assetId}/${b.path}` ? -1 : 1);
  files.sort(order); omitted.sort(order);
  const { assetId, revision } = manifest.scene;
  await put(`${assetId}/${revision}/descriptor.json`, await readFile(join(from, assetId, revision, 'descriptor.json')));
  const tools = { meshoptimizer: await version('meshoptimizer'), sharp: await version('sharp') };
  await put('af-package.json', JSON.stringify({ ...manifest, packageVersion: DELIVERY_VERSION, delivery: { source: { scene: manifest.scene, manifestSha256: sha256(source) }, tools, files, omitted } }, null, 1) + '\n');
  const again = await open(out); // the finished package has to pass the loader too
  if (again.receipt.scene.contentSha256 !== pkg.receipt.scene.contentSha256) throw new Error('The small package holds another scene');
  const worst = key => Math.max(0, ...files.map(f => f[key] ?? 0));
  const report = { scene: manifest.scene, sourceManifestSha256: sha256(source), manifestSha256: again.receipt.manifestSha256, tools, bytes: { original: before, small: after }, filesMadeSmaller: files.length, filesLeftOut: omitted.length,
    largest: Object.fromEntries(['positionErrorMetres', 'normalErrorDegrees', 'uvError', 'flattenedTriangles'].map(key => [key, worst(key)])) };
  if (mbit !== null) report.load = await (await import('./load-time.mjs')).loadTimes({ original: from, small: out }, Number(mbit));
  if (reportTo) await writeFile(resolve(reportTo), JSON.stringify(report, null, 2) + '\n');
  console.log(`${assetId} ${revision}: ${(before / 1e6).toFixed(1)} MB to ${(after / 1e6).toFixed(1)} MB; ${files.length} files made smaller, ${omitted.length} left out; ` +
    `largest error: position ${(worst('positionErrorMetres') * 1000).toFixed(2)} mm, normal ${worst('normalErrorDegrees').toFixed(3)} degrees` +
    (report.load ? `; loading at ${mbit} Mbit/s: ${(report.load.original.totalMs / 1000).toFixed(1)} s to ${(report.load.small.totalMs / 1000).toFixed(1)} s` : ''));
}

try { await main(); } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }
