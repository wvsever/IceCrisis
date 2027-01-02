/**
 * Pictures of all five games to lay beside those of another commit, in software WebGPU. They say how a game looks and nothing about how fast it is.
 *
 *   node docs/programme/baselines/baseline.mjs build                      installs and builds the five games
 *   node docs/programme/baselines/baseline.mjs take <folder> [part,part]  draws the views of views.json, or only these parts of it
 *   node docs/programme/baselines/baseline.mjs take <folder> <part> --share=2/4  draws the second quarter of the views of a part, for a runner that does it beside three others
 *   node docs/programme/baselines/baseline.mjs gather <folder> <part> <folder>..  makes one complete set of the shares that several runners drew
 *   node docs/programme/baselines/baseline.mjs check <folder>             fails when a picture is empty, has another size or was not drawn with WebGPU; `take` does this too
 *   node docs/programme/baselines/baseline.mjs compare <folder> <folder>  fails when two sets differ in more than ten points by one step, and says where
 *   node docs/programme/baselines/baseline.mjs manifest <folder> <file>   puts what `take` noted for each part into one file for Git
 *
 * The pictures stay out of Git (decision 0006). For a baseline, the manifest goes here and the pictures go to the shared project files.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { examine } from '../../../arctic-engine/e2e/pictures.ts';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../../..');
const { size, parts } = JSON.parse(readFileSync(join(here, 'views.json'), 'utf8'));
const [what, ...words] = process.argv.slice(2);
/** The views of one share, of `2/4` the second quarter; neighbours go to different runners, as they often cost the same. */
const viewsOf = (name, share) => { const { views } = parts[name] ?? stop(`No part ${name}`), [at, of] = share?.split('/').map(Number) ?? [1, 1]; if (!share) return views; if (!views || !(at >= 1 && at <= of && of <= views.length)) stop(`No share ${share} of ${name}`); return views.filter((_, n) => n % of === at - 1); };
/** What is noted of each picture. */
const noted = (folder) => readdirSync(folder).filter((f) => f.endsWith('.png')).sort().map((file) => { const data = readFileSync(join(folder, file)); return { file, bytes: data.length, width: data.readUInt32BE(16), height: data.readUInt32BE(20), sha256: createHash('sha256').update(data).digest('hex') }; });
/** Are these all the pictures of a part? */
const complete = ({ pictures, names }, files) => files.length === pictures && (!names || names.slice().sort().join(',') === files.map((f) => f.file).join(','));
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const stop = (why) => { console.error(why); process.exit(2); };
/** The trial courses of Ice Race are part of the baseline, so its build and its tools have to know them. */
const trials = { VITE_ICE_RACE_TRIALS: '1' };

/** A page of a browser, to read pictures with. */
const reader = async () => { const { chromium } = createRequire(join(root, 'games/ice-race/package.json'))('@playwright/test'), browser = await chromium.launch(); return { browser, page: await browser.newPage() }; };
/** With what the scripts of the games say they drew. They write it down in different places. */
function drawnWith(folder) {
  const said = new Set(readdirSync(folder).filter((f) => f.endsWith('.json') && f !== 'part.json').flatMap((f) => { const d = JSON.parse(readFileSync(join(folder, f), 'utf8')); return (d.opened ? (d.opened.backend === d.witness?.backend && d.witness.presented > 0 && (d.witness.software || /swiftshader|llvmpipe|software|basic render/i.test(d.witness.card ?? '')) && d.witness.errors?.length === 0 && d.errors?.length === 0 ? d.witness.backend : null) : undefined) ?? d.backend?.actual ?? d.info?.backend ?? d.graphics?.backend ?? d.pictures?.map((p) => p.backend ?? d.backend) ?? null; }));
  return said.size === 1 ? [...said][0] : null;
}
/** What is wrong with the pictures of a part. */
async function wrong(page, folder) {
  const [width, height] = size.split('x').map(Number), backend = drawnWith(folder), found = [];
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.png'))) {
    found.push(...(await examine(page, readFileSync(join(folder, file)), backend, { width, height, backend: 'webgpu' })).map((f) => `${file} ${f}`));
  }
  return found;
}

if (what === 'build') {
  for (const folder of new Set(Object.values(parts).map((p) => p.folder))) for (const command of [['ci', '--no-audit', '--no-fund'], ['run', 'build']]) {
    const { status } = spawnSync('npm', command, { cwd: join(root, folder), stdio: 'inherit', env: { ...process.env, ...trials } }); if (status) stop(`${folder}: npm ${command[0]} failed`);
  }
} else if (what === 'take') {
  const share = words.find((w) => w.startsWith('--share='))?.slice(8), plain = words.filter((w) => !w.startsWith('--')), out = resolve(plain[0] ?? stop('Which folder?')), wanted = plain[1]?.split(',') ?? Object.keys(parts); let failed = 0;
  if (share && (!/^\d+\/\d+$/.test(share) || wanted.length !== 1)) stop('A share is like 2/4, of one part');
  const { browser, page } = await reader();
  for (const name of wanted) {
    const views = viewsOf(name, share), { folder, env, run, pictures } = parts[name], to = join(out, name), from = Date.now(); if (existsSync(to)) stop(`${to} is there already; a set is never overwritten`);
    mkdirSync(to, { recursive: true });
    // Arctic Leap's own server may need a moment to stop after the part before, and refuses to start until then.
    for (let n = 0; n < 60 && folder.includes('arctic-leap') && await fetch('http://localhost:4173').then(() => true, () => false); n++) await new Promise((r) => setTimeout(r, 1000));
    const fill = (s) => s.replace('SIZE', size).replace('OUT', to).replace('VIEWS', views?.join(',')), [command, ...args] = run.map(fill);
    // `--only=` and the like hold neither word, so nothing else is replaced.
    const { status } = spawnSync(command, args, { cwd: join(root, folder), stdio: 'inherit', env: { ...process.env, ...trials, ...Object.fromEntries(Object.entries(env).map(([k, v]) => [k, fill(v)])) } });
    const files = noted(to);
    const bad = await wrong(page, to), good = !status && !bad.length && (share ? files.length >= views.length : complete(parts[name], files)); if (!good) failed++; if (bad.length) console.log(bad.join('\n'));
    console.log(good ? 'ok  ' : 'FAIL', name, `${files.length} of ${pictures} pictures${share ? `, share ${share}` : ''}, ${Math.round((Date.now() - from) / 1000)} s`);
    writeFileSync(join(to, 'part.json'), JSON.stringify({ part: name, share, good, commit: git('rev-parse', 'HEAD'), changed: git('status', '--porcelain', '--', 'games').split('\n').filter(Boolean), graphics: 'software WebGPU (SwiftShader)', taken: new Date().toISOString(), pictures: files }, null, 1) + '\n');
  }
  await browser.close(); process.exitCode = failed ? 1 : 0;
} else if (what === 'gather') {
  const [out, name, ...from] = words, part = parts[name] ?? stop(`No part ${name}`), to = join(resolve(out), name); if (existsSync(to)) stop(`${to} is there already; a set is never overwritten`);
  const shares = from.map((f) => ({ folder: resolve(f), ...JSON.parse(readFileSync(join(f, 'part.json'), 'utf8')) })), why = (text) => stop(`${name} is not complete: ${text}`), same = (key) => new Set(shares.map((s) => s[key])).size === 1;
  if (shares.map((s) => s.share).sort().join() !== shares.map((_, n) => `${n + 1}/${shares.length}`).sort().join()) why(`shares ${shares.map((s) => s.share)}`);
  if (!same('commit') || !same('graphics') || shares.some((s) => s.part !== name || !s.good || s.changed.length)) why('a share is not good, or of something else');
  mkdirSync(to, { recursive: true });
  shares.forEach((s) => { for (const f of readdirSync(s.folder)) if (f.endsWith('.png') || (f.endsWith('.json') && f !== 'part.json')) { const target = join(to, f.endsWith('.png') ? f : `share-${s.share.split('/')[0]}-${f}`); if (existsSync(target)) why(`${f} twice`); copyFileSync(join(s.folder, f), target); } });
  const pictures = noted(to), said = shares.flatMap((s) => s.pictures).sort((a, b) => (a.file < b.file ? -1 : 1));
  if (JSON.stringify(pictures) !== JSON.stringify(said)) why('a picture is not the one that was looked at'); if (!complete(part, pictures)) why(`${pictures.length} of ${part.pictures} pictures`);
  writeFileSync(join(to, 'part.json'), JSON.stringify({ part: name, good: true, commit: shares[0].commit, changed: [], graphics: shares[0].graphics, taken: shares.map((s) => s.taken).sort().at(-1), pictures }, null, 1) + '\n'); console.log('ok  ', name, `${pictures.length} pictures from ${shares.length} shares`);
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
    }, [a, b].map((d) => readFileSync(join(d, name)).toString('base64')));
    // Drawing in software on several cores does not always round the last step the same way.
    if (seen.hair) { other--; equal++; console.log('nearly  ', name, seen.hair); } else console.log('DIFFERS ', name, seen);
  }
  await browser.close(); console.log(`${equal} equal or nearly, ${other} not`); process.exitCode = other ? 1 : 0;
} else if (what === 'manifest') {
  if (words.length !== 2) stop('Which folder, and which file?');
  const folder = resolve(words[0]), all = readdirSync(folder).filter((p) => existsSync(join(folder, p, 'part.json'))).sort().map((p) => JSON.parse(readFileSync(join(folder, p, 'part.json'), 'utf8'))), bad = all.filter((p) => !p.good); if (bad.length) stop(`Not complete: ${bad.map((p) => p.part)}`);
  writeFileSync(words[1], JSON.stringify({ schema: 1, size, parts: all }, null, 1) + '\n'); console.log(all.length, 'parts,', all.reduce((n, p) => n + p.pictures.length, 0), 'pictures');
} else stop('build, take, gather, check, compare or manifest?');
