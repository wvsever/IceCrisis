// A 360 degree picture of one scene package, for use as a distant backdrop. --ring N surrounds the eye with N copies of the scene.
// Usage: xvfb-run -a node panorama.mjs --package DIR --out DIR --eye x,y,z [--profile clear-daylight] [--sun-azimuth D] [--sun-elevation D] [--white LUX]
//        [--reach 0.3] [--ring 1] [--far 18000] [--columns 8192] [--rows N] [--range 1.4] [--without AF-SEAICE-001] [--level 0] [--faces 8] [--hardware]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from './tools/browser.mjs';
import { encodePng } from './tools/png.mjs';
import { serve } from './tools/serve.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const NUMBERS = { 'sun-azimuth': undefined, 'sun-elevation': undefined, white: undefined, reach: 0.3, far: 18000, ring: 1, columns: 8192, rows: undefined, range: 1.4, level: 0, faces: 8, timeout: 1200 };
const TEXTS = { package: undefined, out: undefined, eye: undefined, profile: 'clear-daylight', without: 'AF-SEAICE-001' };

export function parseArguments(argv) {
  const o = { ...NUMBERS, ...TEXTS, hardware: false };
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].replace(/^--/, '');
    if (argv[i] === '--hardware') { o.hardware = true; continue; }
    if (!argv[i].startsWith('--') || !(name in NUMBERS || name in TEXTS)) throw new Error(`Unknown argument ${argv[i]}`);
    if (argv[++i] === undefined) throw new Error(`--${name} needs a value`);
    o[name] = name in NUMBERS ? Number(argv[i]) : argv[i];
    if (name in NUMBERS && !Number.isFinite(o[name])) throw new Error(`--${name} must be a number`);
  }
  if (!o.package || !o.out || !o.eye) throw new Error('--package, --out and --eye are required');
  o.eye = o.eye.split(',').map(Number);
  if (o.eye.length !== 3 || !o.eye.every(Number.isFinite) || o.eye[1] <= 0) throw new Error('--eye must be x,y,z above the water');
  // Square texels at the horizon, in steps that halve cleanly for smaller copies.
  o.rows ??= Math.round(o.columns / (2 * Math.PI) * o.reach / 16) * 16;
  if (![o.columns, o.rows, o.faces, o.level, o.ring].every(Number.isInteger) || o.columns < 64 || o.rows < 16 || !(o.reach > 0 && o.reach <= 2) || !(o.range > 0) || !(o.white === undefined || o.white > 0) || !(o.far >= 100)) throw new Error('Unsupported panorama size, reach or range');
  o.without = o.without.split(',').filter(Boolean);
  return o;
}

const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim();

export async function panorama(o) {
  const out = resolve(o.out), dist = await mkdtemp(join(tmpdir(), 'af-panorama-'));
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error(`Output directory is not empty: ${out}`);
  let server, browser;
  try {
    const { build } = await import('vite');
    await build({ root: ROOT, configFile: join(ROOT, 'vite.config.js'), logLevel: 'warn', build: { outDir: dist, emptyOutDir: true, rollupOptions: { input: join(ROOT, 'panorama.html') } } });
    server = await serve({ dist, packageDir: resolve(o.package) });
    browser = await launch('webgpu', o);
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), problems = [];
    page.on('pageerror', e => problems.push(`page error: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    page.on('request', r => { const u = new URL(r.url()); if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== server.origin) problems.push(`external request: ${r.url()}`); });
    page.setDefaultTimeout(o.timeout * 1000);
    await page.goto(`${server.origin}/panorama.html`);
    await page.waitForFunction(() => window.panoramaReady);
    // About twice as many pixels as texels along each side, averaged afterwards.
    const result = await page.evaluate(settings => window.capturePanorama(settings), { eye: o.eye, reach: o.reach, faces: o.faces, columns: o.columns, rows: o.rows, range: o.range, far: o.far, ring: o.ring, level: o.level, without: o.without, profile: o.profile,
      sunAzimuth: o['sun-azimuth'], sunElevation: o['sun-elevation'], white: o.white, facePixels: Math.min(4096, Math.round(o.rows * 1.7 * (1 + o.reach))), anisotropy: o.hardware ? 8 : 4 });
    if (problems.length) throw new Error(problems.join('\n'));
    if (result.receipt.backend.actual !== 'webgpu') throw new Error(`backend is ${result.receipt.backend.actual}`);
    if (!(result.receipt.landShare > 0.01)) throw new Error('The picture shows no land');
    const files = {};
    for (const [name, key] of [['colour.png', 'colour'], ['data.png', 'data'], ['colour.webp', 'small']]) {
      const pixels = Buffer.from(result[key], 'base64'), bytes = key === 'small' ? pixels : encodePng(o.columns, o.rows, 3, pixels);
      await writeFile(join(out, name), bytes);
      files[name] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
    }
    const receipt = { schemaVersion: 1, kind: 'panorama', stage: 'DEV', commit: git('rev-parse', 'HEAD'), workingTreeDirty: git('status', '--porcelain', '--', ROOT) !== '',
      columns: o.columns, rows: o.rows, reach: o.reach, range: o.range, eye: o.eye, distanceMetresAt255: o.far, ring: o.ring, sunAzimuthDegrees: result.receipt.lighting.sun.azimuthDegrees, sunElevationDegrees: result.receipt.lighting.sun.elevationDegrees, whiteLux: o.white ?? result.receipt.lighting.sun.illuminanceLux,
      encoding: 'colour.png: sRGB-encoded linear radiance divided by range; 1 is white ground that receives whiteLux. data.png: red is horizontal distance, green is the share of land. colour.webp is a lossy copy of colour.png.',
      environment: o.hardware ? 'hardware as reported by adapter' : 'CPU software rendering', files, ...result.receipt };
    await writeFile(join(out, 'panorama.json'), JSON.stringify(receipt, null, 2) + '\n');
    return receipt;
  } finally { await browser?.close(); await server?.close(); await rm(dist, { recursive: true, force: true }); }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try { const r = await panorama(parseArguments(process.argv.slice(2))); console.log(`PASS ${r.columns}x${r.rows}, land ${(r.landShare * 100).toFixed(1)}%, clipped ${(r.clippedShare * 100).toFixed(2)}%`); }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}
