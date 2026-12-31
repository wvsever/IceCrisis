/**
 * Pictures of all five games to lay beside those of another commit, in software WebGPU. They say how a game looks and nothing about how fast it is.
 *
 *   node docs/programme/baselines/baseline.mjs build                      installs and builds the five games
 *   node docs/programme/baselines/baseline.mjs take <folder> [part,part]  draws the views of views.json, or only these parts of it
 *   node docs/programme/baselines/baseline.mjs check <folder>             fails when a picture is empty, has another size or was not drawn with WebGPU; `take` does this too
 *   node docs/programme/baselines/baseline.mjs compare <folder> <folder>  fails when two sets differ in more than ten points by one step, and says where
 *   node docs/programme/baselines/baseline.mjs manifest <folder> <file>   puts what `take` noted for each part into one file for Git
 *
 * The pictures stay out of Git (decision 0006). For a baseline, the manifest goes here and the pictures go to the shared project files.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { faults, look } from '../../../arctic-engine/debug/picture.ts';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../../..');
const { size, parts } = JSON.parse(readFileSync(join(here, 'views.json'), 'utf8'));
const [what, ...words] = process.argv.slice(2);
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const stop = (why) => { console.error(why); process.exit(2); };
/** The trial courses of Ice Race are part of the baseline, so its build and its tools have to know them. */
const trials = { VITE_ICE_RACE_TRIALS: '1' };

/** A page of a browser, to read pictures with. */
const reader = async () => { const { chromium } = createRequire(join(root, 'games/ice-race/package.json'))('@playwright/test'), browser = await chromium.launch(); return { browser, page: await browser.newPage() }; };
const text = (file) => readFileSync(file).toString('base64');
/** With what the scripts of the games say they drew. They write it down in different places. */
function drawnWith(folder) {
  const said = new Set(readdirSync(folder).filter((f) => f.endsWith('.json') && f !== 'part.json').flatMap((f) => { const d = JSON.parse(readFileSync(join(folder, f), 'utf8')); return d.backend?.actual ?? d.info?.backend ?? d.graphics?.backend ?? d.pictures?.map((p) => p.backend ?? d.backend) ?? null; }));
  return said.size === 1 ? [...said][0] : null;
}
/** What is wrong with the pictures of a part. */
async function wrong(page, folder) {
  const [width, height] = size.split('x').map(Number), backend = drawnWith(folder), found = [];
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.png'))) {
    const seen = await page.evaluate(`(async (look, png) => { const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return { width: i.width, height: i.height, ...look(c.getImageData(0, 0, i.width, i.height)) }; })(${look}, '${text(join(folder, file))}')`);
    found.push(...faults({ ...seen, backend }, { width, height, backend: 'webgpu' }).map((f) => `${file} ${f}`));
  }
  return found;
}

if (what === 'build') {
  for (const folder of new Set(Object.values(parts).map((p) => p.folder))) for (const command of [['ci', '--no-audit', '--no-fund'], ['run', 'build']]) {
    const { status } = spawnSync('npm', command, { cwd: join(root, folder), stdio: 'inherit', env: { ...process.env, ...trials } }); if (status) stop(`${folder}: npm ${command[0]} failed`);
  }
} else if (what === 'take') {
  const out = resolve(words[0] ?? stop('Which folder?')), wanted = words[1]?.split(',') ?? Object.keys(parts); let failed = 0;
  const { browser, page } = await reader();
  for (const name of wanted) {
    const { folder, env, run, pictures } = parts[name] ?? stop(`No part ${name}`), to = join(out, name), from = Date.now(); if (existsSync(to)) stop(`${to} is there already; a set is never overwritten`);
    mkdirSync(to, { recursive: true });
    // Arctic Leap's own server may need a moment to stop after the part before, and refuses to start until then.
    for (let n = 0; n < 60 && folder.includes('arctic-leap') && await fetch('http://localhost:4173').then(() => true, () => false); n++) await new Promise((r) => setTimeout(r, 1000));
    const fill = (s) => s.replace('SIZE', size).replace('OUT', to), [command, ...args] = run.map(fill);
    // `--only=` and the like hold neither word, so nothing else is replaced.
    const { status } = spawnSync(command, args, { cwd: join(root, folder), stdio: 'inherit', env: { ...process.env, ...trials, ...Object.fromEntries(Object.entries(env).map(([k, v]) => [k, fill(v)])) } });
    const files = readdirSync(to).filter((f) => f.endsWith('.png')).sort().map((file) => { const data = readFileSync(join(to, file)); return { file, bytes: data.length, width: data.readUInt32BE(16), height: data.readUInt32BE(20), sha256: createHash('sha256').update(data).digest('hex') }; });
    const bad = await wrong(page, to), good = !status && files.length === pictures && !bad.length; if (!good) failed++; if (bad.length) console.log(bad.join('\n'));
    console.log(good ? 'ok  ' : 'FAIL', name, `${files.length} of ${pictures} pictures, ${Math.round((Date.now() - from) / 1000)} s`);
    writeFileSync(join(to, 'part.json'), JSON.stringify({ part: name, good, commit: git('rev-parse', 'HEAD'), changed: git('status', '--porcelain', '--', 'games').split('\n').filter(Boolean), graphics: 'software WebGPU (SwiftShader)', taken: new Date().toISOString(), pictures: files }, null, 1) + '\n');
  }
  await browser.close(); process.exitCode = failed ? 1 : 0;
} else if (what === 'check') {
  const folder = resolve(words[0] ?? stop('Which folder?')), all = readdirSync(folder).filter((p) => existsSync(join(folder, p, 'part.json'))), { browser, page } = await reader(); let bad = all.length ? 0 : 1;
  for (const name of all) for (const f of await wrong(page, join(folder, name))) { bad++; console.log('FAIL', `${name}/${f}`); }
  await browser.close(); console.log(`${all.length} parts, ${bad} faults`); process.exitCode = bad ? 1 : 0;
} else if (what === 'compare') {
  if (words.length !== 2) stop('Which two folders?');
  const [a, b] = words.map((w) => resolve(w)), read = (d) => new Map(readdirSync(d).filter((p) => existsSync(join(d, p, 'part.json'))).flatMap((p) => JSON.parse(readFileSync(join(d, p, 'part.json'), 'utf8')).pictures.map((f) => [`${p}/${f.file}`, f]))), [one, two] = [read(a), read(b)];
  // A part that was not taken again is named and does not count; a picture missing from a part does.
  const partsOf = (m) => new Set([...m.keys()].map((k) => k.split('/')[0])), again = partsOf(two), left = [...partsOf(one)].filter((q) => !again.has(q)); if (!again.size) stop(`No pictures in ${b}`);
  if (left.length) console.log('not taken again:', left.join(', ')); for (const k of [...one.keys()]) if (left.includes(k.split('/')[0])) one.delete(k);
  const { browser, page } = await reader(); let equal = 0, other = 0;
  for (const name of [...new Set([...one.keys(), ...two.keys()])].sort()) {
    const x = one.get(name), y = two.get(name); if (!x || !y) { other++; console.log('MISSING ', name, 'in', x ? b : a); continue; }
    if (x.sha256 === y.sha256) { equal++; continue; } other++;
    const seen = await page.evaluate(async (both) => {
      const [p, q] = await Promise.all(both.map(async (d) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height); }));
      if (p.width !== q.width || p.height !== q.height) return 'another size'; let any = 0, clear = 0, most = 0, box = [1e9, 1e9, -1, -1];
      for (let n = 0; n < p.data.length; n += 4) { const d = Math.max(...[0, 1, 2].map((k) => Math.abs(p.data[n + k] - q.data[n + k]))); if (!d) continue; any++; if (d > 8) clear++; most = Math.max(most, d); const at = n / 4, u = at % p.width, v = (at - u) / p.width; box = [Math.min(box[0], u), Math.min(box[1], v), Math.max(box[2], u), Math.max(box[3], v)]; }
      const all = p.data.length / 4; return any <= 10 && most <= 1 ? { hair: `${any} points of ${all}, by 1 of 255` } : any ? `${(any / all * 100).toFixed(2)}% of the points, ${(clear / all * 100).toFixed(2)}% by more than 8 of 255, at most ${most}, within ${box}` : 'the same picture in another file';
    }, [a, b].map((d) => text(join(d, name))));
    // Drawing in software on several cores does not always round the last step the same way.
    if (seen.hair) { other--; equal++; console.log('nearly  ', name, seen.hair); } else console.log('DIFFERS ', name, seen);
  }
  await browser.close(); console.log(`${equal} equal or nearly, ${other} not`); process.exitCode = other ? 1 : 0;
} else if (what === 'manifest') {
  if (words.length !== 2) stop('Which folder, and which file?');
  const folder = resolve(words[0]), all = readdirSync(folder).filter((p) => existsSync(join(folder, p, 'part.json'))).sort().map((p) => JSON.parse(readFileSync(join(folder, p, 'part.json'), 'utf8'))), bad = all.filter((p) => !p.good); if (bad.length) stop(`Not complete: ${bad.map((p) => p.part)}`);
  writeFileSync(words[1], JSON.stringify({ schema: 1, size, parts: all }, null, 1) + '\n'); console.log(all.length, 'parts,', all.reduce((n, p) => n + p.pictures.length, 0), 'pictures');
} else stop('build, take, check, compare or manifest?');
