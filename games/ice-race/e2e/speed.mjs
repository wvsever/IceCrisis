/**
 * Measures how fast built games draw: node e2e/speed.mjs [out.json] [--course=pack-ice|harbour|...] [--backend=webgpu|webgl2] [--gpu] [--only=01,03] [--root=<games/ice-race of a worktree>]...
 * Two roots are compared, one after the other and again: A B A B. Each needs its own build in dist/. The measured build needs nothing special in it; this script brings all it uses.
 *   --extra="mirror=0&fur=0"  gives the page of B these words in its address, so that one effect can be measured. With one root, B is the same build as A
 *   --part=views|race   only the fixed views, or only the real race with 7 computer bears
 *   --frames=240 --warm=60 --seconds=40 --repeat=2
 *   --fixed-ratio       in the race, the game may not draw fewer pixels when it is slow; the fair way to compare two builds that are both too slow
 *   --no-vsync          the race does not wait for the screen; the views never do
 *   --split=Scene       cuts the passes into pictures with this name at each other material, to see what each costs. The whole gets slower by it, so only the shares count
 *   --land              the development builds with their landscape, in dist-development/
 *   --headless          with --gpu a window is shown, as for a player; leave it in front and do not touch the computer
 * The card's time is that of all its passes added up; `span` is from the start of the first to the end of the last, with the time in which the card waits for the processor.
 * Without --gpu it draws in software. That only shows that the script works, and it is marked so everywhere.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, release } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { launch, listen, options, seen, serve, SOFTWARE, witness } from './browser.mjs';
import { takeFrames } from '../../../arctic-engine/e2e/frames.mjs';
import { SAME_LOTS, sim } from './driver.mjs';
import { choose, courses, height, viewsOf, width } from './views.mjs';

const o = options({ course: courses, backend: ['webgpu', 'webgl2'], gpu: true, only: 'text', root: 'list', extra: 'text', part: ['views', 'race'], frames: 'number', warm: 'number', seconds: 'number', repeat: 'number', 'fixed-ratio': true, 'no-vsync': true, headless: true, land: true, split: 'text' });
const { course = 'pack-ice', backend = 'webgpu', gpu = false, part, root = ['.'] } = o, number = (name, usual) => { const v = Number(o[name] ?? usual); if (!Number.isInteger(v) || v < 1) { console.error(`--${name} has to be a whole number`); process.exit(2); } return v; };
const count = number('frames', 240), warm = number('warm', 60), seconds = number('seconds', 40), repeat = number('repeat', 2), views = choose(viewsOf(course), o.only);
if (root.length > 2) { console.error('One or two roots'); process.exit(2); }
const out = resolve(o.words[0] ?? `test-results/speed-${course}-${backend}.json`);

/** Which build this is, and how large. */
function look(path) {
  const folder = resolve(path), dist = join(folder, o.land ? 'dist-development' : 'dist');
  if (!existsSync(join(dist, 'index.html'))) { console.error(`No build in ${dist}. Run "npm run build${o.land ? ':development' : ''}" there first.`); process.exit(2); }
  const git = (...a) => execFileSync('git', ['-C', folder, ...a], { encoding: 'utf8' }).trim(), all = (d) => readdirSync(d, { recursive: true }).map((f) => join(d, f)).filter((f) => statSync(f).isFile()).sort();
  const files = all(dist).map((f) => { const b = readFileSync(f); return { file: relative(dist, f).replaceAll('\\', '/'), bytes: b.length, gzip: gzipSync(b).length, sha256: createHash('sha256').update(b).digest('hex') }; }), sum = (of, key) => of.reduce((n, f) => n + f[key], 0), code = files.filter((f) => !f.file.startsWith('models/'));
  const newest = Math.max(...all(join(folder, 'src')).map((f) => statSync(f).mtimeMs)), warnings = [], changed = git('status', '--porcelain', '--', 'src', 'index.html', 'server');
  if (changed) warnings.push('has changes that are not in the commit');
  if (newest > statSync(join(dist, 'index.html')).mtimeMs) warnings.push('the build is older than the newest source file');
  return { root: folder, commit: git('rev-parse', 'HEAD'), subject: git('log', '-1', '--format=%s'), warnings, build: { sha256: createHash('sha256').update(files.map((f) => f.file + f.sha256).join()).digest('hex'), bytes: sum(files, 'bytes'), code: sum(code, 'bytes'), codeGzip: sum(code, 'gzip'), files } };
}
/** The middle and the slow end of a list of milliseconds. */
function spread(list) {
  const v = list.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b), at = (p) => Math.round(v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)] * 1000) / 1000;
  return v.length ? { n: v.length, p50: at(.5), p95: at(.95), p99: at(.99), max: at(1) } : null;
}

const extra = typeof o.extra === 'string' ? o.extra.replace(/^[?&]+/, '') : ''; if (o.extra && !extra) { console.error('--extra needs words for the address, such as --extra="mirror=0"'); process.exit(2); }
if (extra && root.length < 2) root.push(root[0]);
const games = root.map((r, n) => ({ name: 'AB'[n], ...(n && extra ? { extra } : {}), ...look(r) })), driver = part === 'views' ? '' : await sim();
const result = { schema: 1, kind: gpu ? 'measurement on the graphics card' : 'SOFTWARE DRAWING, NOT A HARDWARE MEASUREMENT', hardware: gpu, started: new Date().toISOString(), course, requested: backend, width, height, pixelRatio: 1, frames: count, warm, seconds, fixedRatio: !!o['fixed-ratio'], vsync: !o['no-vsync'], window: gpu && !o.headless ? 'shown' : 'headless', computer: { system: `${process.platform} ${release()}`, processor: cpus()[0]?.model, node: process.version }, games, runs: [], issues: [] };
const save = async () => { await mkdir(dirname(out), { recursive: true }); await writeFile(out, JSON.stringify(result, null, 2) + '\n'); };
for (const g of games) { console.log(`${g.name}  ${g.commit.slice(0, 8)}  ${g.subject}${g.extra ? `  with ${g.extra}` : ''}`); for (const w of g.warnings) console.log(`   WARNING: ${w}`); }
if (games[1] && !extra && games[0].build.sha256 === games[1].build.sha256) console.log('Both builds are the same, so every difference is chance.');

async function open(browser, url, still, issues, fixed = false) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  // Without a graphics card the first pictures hold up the page for minutes.
  page.setDefaultTimeout(600_000); listen(page, (p) => issues.push(p)); await takeFrames(page, { still, timers: true, split: o.split ?? '' }); await witness(page);
  // The game gives up pixels only while it has the focus.
  if (fixed) await page.addInitScript(() => { document.hasFocus = () => false; });
  await page.goto(url, { timeout: 120_000 });
  return page;
}
/** What drew it, and refuses everything that is not what was asked for. */
async function check(page) {
  const real = await seen(page), card = real.card, state = await page.evaluate(async () => ({ visibility: document.visibilityState, focus: document.hasFocus(), away: window.__frames.away, canvas: [document.querySelector('#view').width, document.querySelector('#view').height], pixelRatio: devicePixelRatio, screen: [screen.width, screen.height], charging: await navigator.getBattery?.().then((b) => b.charging) ?? null, gpuTimer: !!(window.__frames.device?.features.has('timestamp-query') || window.__frames.timer), rendererStartup: JSON.parse(document.querySelector('#view').dataset.gpuStartup ?? 'null') }));
  if (real.backend !== backend) throw new Error(`Asked for ${backend}, got ${real.backend}`);
  if (!card || (SOFTWARE.test(card) || real.software) === gpu) throw new Error(`Not drawn ${gpu ? 'by the graphics card, so this is not a measurement' : 'in software; use --gpu to measure a graphics card'}: ${card || 'unknown card'}`);
  if (state.visibility !== 'visible') throw new Error('The page was not visible');
  return { card, ...state, errors: real.errors };
}
/** Milliseconds from asking for the page to the first picture of the landscape, and until everything is there. */
const loading = async (page, done) => { await page.waitForFunction(done, null, { timeout: 600_000 }); const ready = await page.evaluate(() => performance.now()); await page.waitForFunction(() => window.__frames.first > 0, null, { timeout: 600_000 }); return { firstPicture: Math.round(await page.evaluate(() => window.__frames.first)), complete: Math.round(ready) }; };

/** Fixed cameras in the empty landscape. Every frame is asked for here, so the screen does not hold anything up, and the time in the world is the same in every build. */
async function measureViews(browser, url, run, more) {
  const page = await open(browser, `${url}/?capture=1&debug&course=${course}&backend=${backend}${more}`, true, run.issues);
  run.load = await loading(page, () => window.iceRaceCapture?.ready);
  await page.addStyleTag({ content: '#menu, #note { display: none !important; }' });
  await page.evaluate(() => {
    const { camera, course } = window.iceRace, f = window.__frames, set = camera.position.set, look = camera.lookAt, at = course.pointAt;
    f.held = true;
    // The menu moves the camera about; it now stays where it is put, and the shadows fall in front of it as in the pictures.
    camera.position.set = function () { return set.apply(this, f.view.position); }; camera.lookAt = function () { return look.apply(this, f.view.target); };
    course.pointAt = (s, side) => { const p = at(s, side); return s === -7 && side === undefined ? { ...p, x: (f.view.position[0] + f.view.target[0]) / 2, z: (f.view.position[2] + f.view.target[2]) / 2 } : p; };
  });
  run.graphics = await check(page);
  if (run.graphics.canvas[0] !== width || run.graphics.canvas[1] !== height) throw new Error(`Drawn at ${run.graphics.canvas}`);
  run.views = [];
  for (const view of views) {
    const raw = await page.evaluate(async ({ view, warm, count }) => {
      const f = window.__frames, { camera, renderer, graphics } = window.iceRace, next = () => f.step(f.stamp + 1000 / 60), before = graphics.frames;
      f.view = view; camera.fov = view.fov; camera.updateProjectionMatrix();
      for (let n = 0; n < warm; n++) await next().whole;
      const { draws, triangles } = f.counted(renderer, next); await f.finished();
      // One at a time: what a frame costs the processor, and how long it takes until the picture is finished.
      const cpu = [], whole = [];
      for (let n = 0; n < count; n++) { const s = next(); cpu.push(s.cpu); whole.push(await s.whole); }
      // Without a pause, two under way as in play: how many come out, and what each costs the graphics card.
      const flying = [], gpu = [], from = performance.now();
      for (let n = 0; n < count; n++) { if (flying.length === 2) await flying.shift(); const s = next(); flying.push(s.whole); gpu.push(s.gpu); }
      await Promise.all(flying); const fps = (count * 1000) / (performance.now() - from), { failure, fault, frames } = window.iceRace.graphics;
      const card = await Promise.all(gpu);
      return { draws, triangles, cpu, whole, gpu: card.map((c) => c?.work ?? null), span: card.map((c) => c?.span ?? null), fps, failure, fault, drawn: frames - before };
    }, { view, warm, count });
    if (raw.failure || raw.fault || raw.drawn !== warm + 1 + 2 * count) throw new Error(`${view.id}: ${raw.failure || raw.fault || `${raw.drawn} frames were drawn`}`);
    run.views.push({ id: view.id, draws: raw.draws, triangles: raw.triangles, fps: Math.round(raw.fps * 10) / 10, gpu: spread(raw.gpu), span: spread(raw.span), cpu: spread(raw.cpu), whole: spread(raw.whole) });
    console.log(`   ${view.id.padEnd(20)} card ${raw.gpu.some((v) => v !== null) ? ms(spread(raw.gpu).p50) : '   none'}  whole ${ms(spread(raw.whole).p50)}  processor ${ms(spread(raw.cpu).p50)}  ${raw.fps.toFixed(1)} fps`);
  }
  run.graphics.errors.push(...(await check(page)).errors); await page.close();
}

/** A real race as a player sees it, driven with key presses by the simple driver. The lots and the falling ice are the same every time. */
async function measureRace(browser, url, run, more) {
  const page = await open(browser, `${url}/?debug&backend=${backend}${more}`, false, run.issues, !!o['fixed-ratio']);
  const load = await loading(page, () => window.iceRace?.renderer && window.iceRace.graphics.frames > 0); run.load ??= load;
  await page.addScriptTag({ content: driver });
  await page.fill('#name', 'Nanuq'); await page.click('#join'); await page.waitForSelector('#lobby:not([hidden])');
  for (let n = 3; n < 7; n++) { await page.click('#more'); await page.waitForFunction((c) => window.iceRace.room.computers === c, n + 1); }
  await page.click(`#courses [data-course="${course}"]`);
  await page.waitForFunction((c) => window.iceRace.room.course === c && !document.querySelector('#start').disabled, course, { timeout: 600_000 });
  await page.click('#start');
  const raw = await page.evaluate(async (seconds) => {
    const { iceRace, __sim, __frames: f } = window, held = new Set(), key = (code, on) => { if (on === held.has(code)) return; if (on) held.add(code); else held.delete(code); dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, cancelable: true })); };
    setInterval(() => { const p = iceRace.pilot, b = p?.race?.boats[p.mine]; if (!b) return; const { gas, wheel, boost } = __sim.decode(__sim.autopilot(iceRace.course, b, 0, false, p.race.tick)); key('KeyW', gas > 0); key('KeyE', boost); key('KeyA', wheel < 0); key('KeyD', wheel > 0); }, 30);
    const until = async (test) => { while (!test()) await new Promise((r) => setTimeout(r, 20)); };
    await until(() => iceRace.pilot?.race?.tick > 0);
    const before = iceRace.ratio, frames = iceRace.graphics.frames, from = performance.now(); f.log = [];
    await until(() => performance.now() - from > seconds * 1000);
    const names = {}; [...iceRace.views.values()][0]?.root.parent?.traverse((m) => { for (const k of [m.material].flat()) if (k) { let top = m; while (top.parent?.parent) top = top.parent; names[k.id] ??= [m.name || m.type, m.geometry?.name, top.name].filter(Boolean).join(' '); } });
    const log = f.log, took = performance.now() - from; f.log = null; await f.finished(); await new Promise((r) => setTimeout(r, 300));
    const { failure, fault } = iceRace.graphics, b = iceRace.pilot.race;
    return { names, log, took, before, drawn: iceRace.graphics.frames - frames, boats: b.boats.length, tick: b.tick, progress: Math.round(b.boats[iceRace.pilot.mine].progress), failure, fault };
  }, seconds);
  if (raw.failure || raw.fault) throw new Error(`Race: ${raw.failure || raw.fault}`);
  if (raw.boats !== 8 || (gpu && raw.progress < seconds)) throw new Error(`No proper race: ${raw.boats} boats, own boat at ${raw.progress} m`);
  const intervals = raw.log.map((r) => r.interval).filter((v) => v !== null), slower = (t) => intervals.filter((v) => v > t).length, ratios = [];
  // Each long frame: when it came, and what it and the two before it cost, so its cause can be told from it.
  const cost = (r) => r && [r.cpu, r.gpu].map((v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : null)), long = [];
  let at = 0; for (const r of raw.log) { at += r.interval ?? 0; if (r.interval > 33.4) { const n = raw.log.indexOf(r); long.push({ second: Math.round(at / 100) / 10, interval: Math.round(r.interval * 10) / 10, cpuGpu: [raw.log[n - 2], raw.log[n - 1], r].map((v) => cost(v) ?? null) }); } if (r.ratio !== ratios.at(-1)?.ratio) ratios.push({ second: Math.round(at / 100) / 10, ratio: r.ratio }); }
  const state = await check(page); run.graphics ??= state;
  run.race = { fps: Math.round((intervals.length * 10_000) / intervals.reduce((a, b) => a + b, 0)) / 10, interval: spread(intervals), over20: slower(20), over33: slower(33.4), over50: slower(50), long, cpu: spread(raw.log.map((r) => r.cpu)), gpu: spread(raw.log.map((r) => r.gpu)), span: spread(raw.log.map((r) => r.span)), ratioAtStart: raw.before, ratio: ratios.at(-1)?.ratio, ratios, canvas: state.canvas, away: state.away, visibility: state.visibility, focus: state.focus, boats: raw.boats, progress: raw.progress };
  // What each pass cost the card in an average frame, the dearest first. Averages, as not every pass comes in every frame.
  const timed = raw.log.filter((r) => r.parts), named = (name) => name.replace(/_(\d+)\b/g, (all, id) => (raw.names[id] ? `${all} (${raw.names[id]})` : all));
  const mean = (what) => { const sum = {}; for (const r of timed) for (const [k, v] of Object.entries(r[what])) sum[k] = (sum[k] ?? 0) + v / timed.length; return Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name: named(name), ms: Math.round(v * 1000) / 1000 })); };
  // `gaps`: the time between the end of one pass and the start of the next, in which the card does what belongs to no pass, or waits.
  run.race.parts = mean('parts'); run.race.gaps = mean('gaps');
  const r = run.race; console.log(`   race                 ${r.fps} fps  interval ${ms(r.interval?.p50)} p99 ${ms(r.interval?.p99)}  ${r.over33} frames over 33 ms  card ${ms(r.gpu?.p50)}  drawn at ${Math.round(r.ratio * 100)}%`);
  for (const { name, ms: v } of r.parts.slice(0, o.split ? 45 : 20)) console.log(`     ${ms(v)}  ${name}`);
  if (r.gaps.length) console.log('     between the passes'); for (const { name, ms: v } of r.gaps.slice(0, 8)) console.log(`     ${ms(v)}  ${name}`);
  run.graphics.errors.push(...state.errors); await page.close();
}
const ms = (v) => (v === undefined || v === null ? '      -' : v.toFixed(2).padStart(7));

try {
  for (let n = 0; n < repeat; n++) for (const g of games) {
    const run = { game: g.name, repeat: n + 1, issues: [] }, more = (g.extra ? `&${g.extra}` : '') + (o.land && !gpu ? '&far=512' : ''); // Painting the far land takes minutes in software.
     result.runs.push(run);
    console.log(`${g.name}${n + 1}`);
    // A new browser each time, so nothing is left in memory or in the store for shaders.
    const server = await serve(g.root, SAME_LOTS, o.land ? ['--development'] : []); let browser;
    try {
      browser = await launch({ gpu, backend, headless: !gpu || !!o.headless, args: ['--autoplay-policy=no-user-gesture-required', `--window-size=${width},${height}`, ...(o['no-vsync'] ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])] });
      run.browser = browser.version();
      // Tells the driver as well, which matters as much as the card.
      run.cards = await browser.newBrowserCDPSession().then((s) => s.send('SystemInfo.getInfo')).then(({ gpu: { devices } }) => devices.map(({ vendorString, deviceString, vendorId, deviceId, driverVersion }) => ({ vendorString, deviceString, vendorId, deviceId, driverVersion }))).catch(() => null);
      if (part !== 'race') await measureViews(browser, server.url, run, more);
      if (part !== 'views') await measureRace(browser, server.url, run, more);
      run.issues.push(...run.graphics.errors.map((e) => `WebGPU: ${e}`));
    } catch (e) { run.issues.push(String(e).split('\n')[0]); } finally { await browser?.close(); server.stop(); }
    for (const i of new Set(run.issues)) { console.log(`   PROBLEM ${i}`); result.issues.push(`${run.game}${run.repeat}: ${i}`); }
    if (run.graphics?.charging === false) console.log('   WARNING: on battery, so slower than it can be');
    await save();
    if (run.issues.some((i) => /^Error: Not drawn/.test(i))) throw new Error('Stopped');
  }
} catch (e) { if (e.message !== 'Stopped') result.issues.push(String(e)); }
const cards = new Set(result.runs.filter((r) => r.graphics).map((r) => `${r.graphics.card}, Chromium ${r.browser}`)); if (cards.size > 1) result.issues.push(`Not the same card and browser in every run: ${[...cards].join(' / ')}`);
await save();

// ---- The table ----
const middle = (list) => { const v = list.filter((x) => typeof x === 'number').sort((a, b) => a - b), h = v.length >> 1; return v.length ? (v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2) : null; };
/** One line: the middle of the repeats of each build, the difference, and how far the repeats of one build are apart. A difference that is not larger than that says nothing. */
function line(what, take, digits = 2) {
  const values = games.map((g) => result.runs.filter((r) => r.game === g.name).map(take).filter((v) => typeof v === 'number')), [a, b] = values.map(middle), show = (v) => (v === null || v === undefined ? '-' : v.toFixed(digits)).padStart(9);
  if (values.every((v) => !v.length)) return;
  const apart = Math.max(...values.map((v) => (v.length > 1 ? (Math.max(...v) - Math.min(...v)) / Math.max(1e-9, middle(v)) : 0))), change = games[1] && a && b !== null ? (b / a - 1) : null;
  console.log(what.padEnd(34) + show(a) + (games[1] ? show(b) + (change === null ? '-' : `${change >= 0 ? '+' : ''}${(change * 100).toFixed(1)}%`).padStart(9) : '') + (repeat > 1 ? `${(apart * 100).toFixed(1)}%`.padStart(9) : '') + (change && repeat > 1 && Math.abs(change) <= apart ? '  (within chance)' : ''));
}
console.log(`\n${result.kind}\n${course}, ${backend}, ${width} x ${height}, ${[...cards].join(' / ') || 'nothing drawn'}\n${''.padEnd(34)}${'A'.padStart(9)}${games[1] ? 'B'.padStart(9) + 'B to A'.padStart(9) : ''}${repeat > 1 ? 'repeats'.padStart(9) : ''}`);
if (part !== 'race') for (const { id } of views) {
  const of = (get) => (r) => { const v = r.views?.find((x) => x.id === id); return v && get(v); };
  console.log(id); line('   card p50 ms', of((v) => v.gpu?.p50)); line('   card p95 ms', of((v) => v.gpu?.p95)); line('   card span p50 ms', of((v) => v.span?.p50)); line('   whole frame p50 ms', of((v) => v.whole?.p50)); line('   processor p50 ms', of((v) => v.cpu?.p50)); line('   frames per second', of((v) => v.fps), 1); line('   draws', of((v) => v.draws), 0); line('   triangles', of((v) => v.triangles), 0);
}
if (part !== 'views') { console.log('race'); line('   frames per second', (r) => r.race?.fps, 1); line('   interval p95 ms', (r) => r.race?.interval?.p95); line('   interval p99 ms', (r) => r.race?.interval?.p99); line('   frames over 33 ms', (r) => r.race?.over33, 0); line('   card p50 ms', (r) => r.race?.gpu?.p50); line('   card span p50 ms', (r) => r.race?.span?.p50); line('   processor p50 ms', (r) => r.race?.cpu?.p50); line('   resolution kept %', (r) => r.race && r.race.ratio * 100, 0); }
console.log('load'); line('   first picture ms', (r) => r.load?.firstPicture, 0); line('   complete ms', (r) => r.load?.complete, 0);
console.log('build, code kB (gzip)'.padEnd(34) + games.map((g) => `${Math.round(g.build.code / 1000)} (${Math.round(g.build.codeGzip / 1000)})`.padStart(13)).join('  '));
if (!gpu) console.log('Drawn in software: these numbers say nothing about a graphics card.');
console.log(out);
if (result.issues.length) { console.error('PROBLEMS', result.issues); process.exitCode = 1; }
