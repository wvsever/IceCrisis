/**
 * Plays a race in real browsers: node e2e/race.mjs [players] [seconds] [folder] [--backend=webgpu|webgl2] [--course=pack-ice|harbour|...] [--software]
 * The first creates it, the others open the link, and all drive with key presses. Without `seconds` they race to the end.
 * Without --backend the game chooses, and has to choose WebGPU. --software draws without a graphics card, slowly; then name a backend. Needs a build in dist/, a graphics card and Edge, or Chrome (CHANNEL=chrome).
 */
import { mkdirSync } from 'node:fs';
import { bot } from '../tests/bot.ts';
import { courseOf } from '../src/sim/courses.ts';
import { decode } from '../src/sim/race.ts';
import { launch, listen, options, seen, serve, witness } from './browser.mjs';
import { courses } from './views.mjs';

const { words, backend, course = 'pack-ice', software = false } = options({ backend: ['webgpu', 'webgl2'], course: courses, software: null }), players = Number(words[0] ?? 3), limit = Number(words[1] ?? 0), folder = words[2] ?? 'test-results';
const want = backend ?? 'webgpu', debug = 'debug' + (backend ? `&backend=${backend}` : '');
if (!software) process.env.CHANNEL ??= 'msedge';
mkdirSync(folder, { recursive: true });
const server = await serve(), port = server.port;
const browser = await launch({ gpu: !software, backend: want, args: ['--autoplay-policy=no-user-gesture-required'] }).catch((e) => { server.stop(); throw e; });
const problems = [], check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) problems.push(what); };
const shot = (page, name) => page.screenshot({ path: `${folder}/${name}.png` });
const open = async (url, name) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  listen(page, (p) => problems.push(`${name}: ${p}`)); await witness(page);
  await page.exposeFunction('bot', (b, side) => decode(bot(courseOf(course), b, side))); await page.goto(url); return page;
};
const enter = async (page, name) => { await page.fill('#name', name); await page.click('#join'); await page.waitForSelector('#lobby:not([hidden])'); };
/** Presses the keys of the game in the page, from what its own copy of the race says. */
const autopilot = (page, line) => page.evaluate((side) => {
  const { iceRace } = window, held = new Set(), key = (code, on) => { if (on === held.has(code)) return; if (on) held.add(code); else held.delete(code); dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, cancelable: true })); };
  setInterval(async () => {
    const p = iceRace.pilot, b = p?.race?.boats[p.mine]; if (!b) return;
    const { gas, wheel, boost } = await window.bot({ ...b }, side);
    key('KeyW', gas > 0); key('KeyE', boost); key('KeyA', wheel < 0); key('KeyD', wheel > 0);
  }, 30);
}, line);

try {
  const first = await open(`http://localhost:${port}/?${debug}`, 'one');
  await first.waitForTimeout(1500); await shot(first, '1-start');
  await enter(first, 'Nanuq');
  await first.waitForFunction(() => window.iceRace?.room?.computers === 3 && !document.querySelector('#start').disabled, null, { timeout: 60_000 });
  check(await first.locator('#players li').count() === 4, 'one player can start against three computer bears');
  for (let n = 0; n < 3; n++) await first.click('#fewer');
  await first.waitForFunction(() => window.iceRace.room.computers === 0);
  await first.click(`#courses [data-course="${course}"]`);
  await first.waitForFunction((c) => window.iceRace.room.course === c && !document.querySelector('#start').disabled, course, { timeout: 60_000 });
  const link = await first.inputValue('#link'), code = new URL(link).searchParams.get('race');
  check(new URL(link).hostname !== 'localhost', `the link is for others: ${link.replace(/\/\/[^:]+/, '//<address>')}`);
  const pages = [first];
  for (let n = 1; n < players; n++) { const p = await open(`http://localhost:${port}/?race=${code}&${debug}`, `player ${n + 1}`); await enter(p, ['Siku', 'Bjørn', 'Aput', 'Miki', 'Ulva', 'Frost', 'Pim'][n - 1]); pages.push(p); }
  await first.waitForFunction((n) => window.iceRace?.room?.players.filter((p) => p.ready).length === n, players, { timeout: 60_000 });
  check((await Promise.all(pages.map((p) => p.evaluate(() => window.iceRace.course.id)))).every((c) => c === course), `everyone sees the course ${course}`);
  await first.waitForTimeout(800); await shot(first, '2-lobby'); await shot(pages[1], '2-lobby-guest');
  check(await pages[1].isHidden('#start'), 'only the host can start');
  // The page took "debug" off its address; the hook stays.
  await first.click('#start');
  await Promise.all(pages.map((p, n) => autopilot(p, [0, 5, -5, 3, -3, 7, -7, 1][n])));
  await first.waitForFunction(() => window.iceRace.pilot?.race?.tick > -150); await shot(first, '3-countdown');
  const until = (tick) => first.waitForFunction((t) => window.iceRace.pilot.race.tick > t || window.iceRace.room.phase !== 'race', tick, { timeout: 60_000 });
  await until(110); await shot(first, '4-away');
  for (const s of [6, 12, 20, 27]) if (!limit || s < limit) { await until(s * 60); await shot(pages[s % players], `5-race-${s}`); }
  if (!limit || limit > 10) {
    const fps = await first.evaluate(() => new Promise((r) => { let n = 0; const from = performance.now(), f = () => { n++; if (performance.now() - from > 2000) r(Math.round(n / 2)); else requestAnimationFrame(f); }; f(); }));
    console.log('frames per second', fps, 'scale', await first.evaluate(() => window.iceRace.ratio), await first.evaluate(() => window.iceRace.graphics?.gpu));
    const seen = await Promise.all(pages.map((p) => p.evaluate(() => ({ tick: window.iceRace.pilot.race.tick, at: window.iceRace.pilot.race.boats.map((b) => b.progress) }))));
    const spread = seen[0].at.map((_, n) => Math.max(...seen.map((s) => s.at[n] - ((s.tick - seen[0].tick) / 60) * 22)) - Math.min(...seen.map((s) => s.at[n] - ((s.tick - seen[0].tick) / 60) * 22)));
    check(Math.max(...spread) < 6, `all browsers show the same race (at most ${Math.max(...spread).toFixed(1)} m apart)`);
    // Someone reloads the page in the middle of the race.
    const id = await pages[1].evaluate(() => window.iceRace.room.grid[window.iceRace.pilot.mine]);
    await pages[1].goto(`${pages[1].url()}&${debug}`); await pages[1].waitForFunction(() => window.iceRace?.pilot?.race, null, { timeout: 30_000 });
    check(await pages[1].evaluate(() => window.iceRace.room.grid[window.iceRace.pilot.mine]) === id, 'a reload brings a player back to their boat');
    await autopilot(pages[1], 5);
  }
  for (const [n, p] of pages.entries()) {
    // Someone who has just come back is in the race before there is a picture.
    await p.waitForFunction(() => window.iceRace.graphics?.frames > 0 || window.iceRace.graphics?.failure, null, { timeout: 30_000 }).catch(() => {});
    const real = await seen(p), said = await p.evaluate(() => { const { backend, requested, reason, frames, failure, fault } = window.iceRace.graphics ?? {}; return { backend, requested, reason, frames, failure, fault }; });
    check(real.backend === want && said.backend === want && said.requested === (backend ?? 'auto') && said.frames > 0 && !said.failure && !said.fault, `player ${n + 1} draws with ${real.backend}, wanted ${want}: ${JSON.stringify(said)}`);
    for (const e of real.errors) problems.push(`player ${n + 1}: WebGPU: ${e}`);
  }
  if (!limit) {
    await first.waitForFunction(() => { const p = window.iceRace.pilot; return p.race.boats[p.mine].finish || window.iceRace.room.phase === 'results'; }, null, { timeout: 200_000 }); await first.waitForTimeout(300); await shot(first, '6-finish');
    await first.waitForFunction(() => window.iceRace.room.phase === 'results', null, { timeout: 60_000 }); await first.waitForTimeout(400); await shot(first, '7-result');
    const rows = await Promise.all(pages.map((p) => p.locator('#players li').allInnerTexts())); console.log(rows[0].map((r) => r.replace(/\s+/g, ' ')).join(' | '));
    check(rows[0].length === players && rows[0].every((r) => /\d:\d\d\.\d\d/.test(r)), 'everyone has a time');
    await first.click('#start'); await first.waitForFunction(() => window.iceRace.room.phase === 'race' && window.iceRace.pilot?.race?.tick < 0); check(true, 'the host can start another race');
  }
} catch (e) { problems.push(String(e)); } finally { await browser.close(); server.stop(); }
for (const p of new Set(problems)) console.log('PROBLEM', p);
process.exit(problems.length ? 1 : 0);
