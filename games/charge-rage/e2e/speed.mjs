/**
 * How fast the built game is on a real graphics card, which part takes the time, and whether it can be played with real keys. Usage:
 *   node e2e/speed.mjs [folder] [--gpu] [--build=dist-development] [--size=1920x1080] [--light=golden,night] [--seconds=20] [--draws=16] [--places=start,donut] [--play] [--windowed] [--flags=steady, or --flags= for none] [--share=0.77]
 * Everything runs at full sharpness, except `asPlayers`: there the game chooses its sharpness itself. The first seconds after opening are thrown away.
 * `--seconds=0` leaves out the driving, `--places=none` the parts. `--play` also plays one whole run of ninety seconds with keys of the keyboard, pressed as somebody with a keyboard does (tests/person.ts); `--split` looks closer at the office and land in place of the other parts: each material left out, drawn plainly, and with half of its triangles.
 * `--blind` draws nothing in that run, to try it without a graphics card.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { demand, files, launch, listen, options, seen, witness } from '../../../arctic-engine/e2e/browser.ts';
import { person } from '../tests/person.ts';
import { yard as yardOf } from '../src/sim/yard.ts';

const o = options({ gpu: true, windowed: true, play: true, split: true, blind: true, size: 'text', seconds: 'number', light: 'text', draws: 'number', places: 'text', build: 'text', flags: 'text', share: 'text' }), out = o.words[0] ?? 'test-results/speed', [width, height] = (o.size ?? '1920x1080').split('x').map(Number), seconds = Number(o.seconds ?? 20), draws = Number(o.draws ?? 16), places = (o.places ?? 'start,donut,high').split(',').filter((p) => p !== 'none');
mkdirSync(out, { recursive: true }); const site = await files(o.build ?? 'dist'), all = {}, problems = [];
const spread = (v) => { const s = [...v].sort((a, b) => a - b), at = (k) => Number((s[Math.min(s.length - 1, Math.floor(s.length * k))] ?? 0).toFixed(1)); return { half: at(0.5), p95: at(0.95), p99: at(0.99), longest: at(1) }; };
const measured = (log) => { const gaps = log.slice(1).map((l, n) => l[0] - log[n][0]); return { pictures: gaps.length, fps: Number(((gaps.length * 1000) / gaps.reduce((a, b) => a + b, 0)).toFixed(1)), between: spread(gaps), script: spread(log.map((l) => l[1])), over20: gaps.filter((g) => g > 20).length, over33: gaps.filter((g) => g > 33.5).length }; };
/** Notes when each picture was made and how long the page itself worked on it. */
const clock = () => { const ask = window.requestAnimationFrame.bind(window), log = (window.__log = []); window.requestAnimationFrame = (f) => ask((now) => { const t = performance.now(); f(now); if (!window.__on) return; const took = performance.now() - t, last = log.at(-1); if (last?.[0] === now) last[1] += took; else log.push([now, took]); }); };
const during = async (page, s) => { await page.evaluate(() => { __log.length = 0; window.__on = true; }); await page.waitForTimeout(s * 1000); return measured(await page.evaluate(() => { window.__on = false; return __log.slice(); })); };
const hold = async (page, want, now) => { for (const k of new Set([...want, ...now])) { if (want.has(k) && !now.has(k)) await page.keyboard.down(k); if (!want.has(k) && now.has(k)) await page.keyboard.up(k); } return want; };

/** One whole run with real keys; gives what the page says at the end. */
async function play(page, light) {
  await page.evaluate(() => { rage.hold(false); }); if (o.blind) await page.evaluate(() => { rage.world.draw = () => {}; }); await page.focus('#start'); await page.keyboard.press('Enter'); const who = person(yardOf(), { late: 0.15, hand: 0.1, patient: 2, wrong: 1, seed: 11 }); let now = new Set(), shot = 0; const from = Date.now(); let run = null;
  for (;;) {
    const s = await page.evaluate(() => ({ phase: rage.phase, run: rage.run })); if (s.phase === 'done') { run = s.run; break; } if (Date.now() - from > 200_000) throw new Error('The run did not end'); if (s.phase !== 'run') { await page.waitForTimeout(50); continue; }
    const k = who(s.run), want = new Set(); if (k.gas) want.add('KeyW'); if (k.brake) want.add('KeyS'); if (k.key) want.add(k.key < 0 ? 'KeyA' : 'KeyD'); now = await hold(page, want, now);
    if (shot < 4 && s.run.tick > [200, 900, 2400, 4200][shot]) { await page.screenshot({ path: join(out, `${light}-play-${++shot}.png`), timeout: 90_000 }); }
    await page.waitForTimeout(25);
  }
  await hold(page, new Set(), now); await page.screenshot({ path: join(out, `${light}-play-result.png`), timeout: 90_000 });
  return { seconds: Math.round((Date.now() - from) / 1000), score: run.score, turns: run.turns, longest: run.best, felled: run.felled, sets: run.sets, multiplier: run.bestChain, chargers: run.chargers.map((c) => `${c.state}${c.counted ? ' counted' : ''}`), says: await page.evaluate(() => document.getElementById('result').innerText) };
}

/** Each part of the scene left out in turn, in one place, with the whole picture timed beside it. Milliseconds until the card is through. */
const parts = (page) => page.evaluate(async ({ draws, places, split }) => {
  rage.hold(true); const w = rage.world, found = {}, hide = (...list) => () => { const was = list.map((x) => x.visible); for (const x of list) x.visible = false; return () => list.forEach((x, n) => { x.visible = was[n]; }); };
  const meshes = (root) => () => { const gone = []; root.traverse((x) => { if (x.isMesh && x.visible) { x.visible = false; gone.push(x); } }); return () => { for (const x of gone) x.visible = true; }; };
  const known = new Set([w.ground.root, w.powder.root, w.dome, w.truck.root, w.cook.root, w.chargers.root, w.snow.root, w.cloud, w.extras.root]), rest = w.scene.children.filter((x) => !known.has(x) && !x.isLight && !/Target|^Object3D$/.test(x.type)), spots = []; w.scene.traverse((x) => { if (x.isSpotLight && !x.parent?.parent?.parent) spots.push(x); });
  const without = { shadow: () => { w.sun.shadow.autoUpdate = false; return () => { w.sun.shadow.autoUpdate = true; }; }, 'office and land': hide(...rest), snow: hide(w.ground.root), powder: hide(w.powder.root), sky: hide(w.dome), truck: meshes(w.truck.root), 'driving bear': meshes(w.bear.root), cook: meshes(w.cook.root), chargers: hide(w.chargers.root), 'falling snow': hide(w.snow.root), cloud: hide(w.cloud), extras: hide(w.extras.root) };
  if (split) {
    for (const k of Object.keys(without)) delete without[k]; const all = new Map(), add = (k, m) => all.set(k, [...(all.get(k) ?? []), m]);
    for (const x of rest) x.traverse((m) => { if (!m.isMesh) return; const name = m.material.name; add(name, m); if (/structure/.test(name)) add(m.isInstancedMesh ? 'trees, hedges, fence, banks' : 'office, paving, houses, big tree', m); });
    let Plain = null; w.truck.root.traverse((x) => { const c = x.material; if (c?.isMeshStandardNodeMaterial && !c.isMeshPhysicalNodeMaterial) Plain = c.constructor; });
    const every = [...all].filter(([k]) => /^af-/.test(k)).flatMap(([, m]) => m), flat = new Map(), plain = (m) => { const c = m.material; if (!flat.has(c)) { flat.set(c, Object.assign(new Plain(), { side: c.side })); } return flat.get(c); };
    const plainly = (list) => () => { const was = list.map((m) => m.material); for (const m of list) m.material = plain(m); return () => list.forEach((m, n) => { m.material = was[n]; }); }, half = (list) => () => { const all = [...new Set(list.map((m) => m.geometry))]; for (const g of all) g.setDrawRange(0, Math.floor((g.index ?? g.attributes.position).count / 6) * 3); return () => { for (const g of all) g.setDrawRange(0, Infinity); }; };
    for (const [k, list] of all) { without[`no ${k}`] = hide(...list); if (/^af-/.test(k)) { without[`plain ${k}`] = plainly(list); without[`half of ${k}`] = half(list); } } without['no land at all'] = hide(...every); without['all plain'] = plainly(every); without['half of all'] = half(every);
  }
  const at = { start: () => { rage.begin(); rage.drive(182); }, donut: () => { rage.begin(); rage.put(6, -6, 0, 6); rage.drive(330, { given: { gas: 1, wheel: 1 } }); }, high: () => { rage.begin(); rage.chase.view = 'high'; rage.put(0, -6, 1, 6); rage.drive(300, { given: { gas: 1, wheel: -1 } }); rage.chase.view = 'behind'; } };
  const once = async () => { await new Promise((r) => requestAnimationFrame(r)); const t = performance.now(); w.draw(rage.camera); const script = performance.now() - t; await rage.settle(); return [performance.now() - t, script]; }, middle = (v) => +v.sort((a, b) => a - b)[v.length >> 1].toFixed(1);
  for (const p of places) {
    at[p](); await rage.settle(); for (let n = 0; n < Math.min(6, draws); n++) await once(); const here = (found[p] = { drawn: null });
    for (const [name, off] of Object.entries(without)) {
      const whole = [], less = [], script = [], first = off(); for (let n = 0; n < Math.min(2, draws - 1); n++) await once(); first();
      for (let n = 0; n < draws; n++) { const [a, b] = await once(); whole.push(a); script.push(b); const back = off(); less.push((await once())[0]); back(); } here[name] = { whole: middle(whole), without: middle(less), script: middle(script) };
    }
    const { info } = w.renderer; info.autoReset = false; info.reset(); await once(); here.drawn = { calls: info.render.drawCalls, triangles: info.render.triangles }; info.autoReset = true;
  }
  return found;
}, { draws, places, split: !!o.split });

const opened = async (page, url) => { const from = Date.now(); await page.goto(url); await page.waitForFunction(() => !document.getElementById('start').disabled || document.getElementById('start').textContent === 'No picture', null, { timeout: 300_000 }); if (await page.evaluate(() => document.getElementById('start').disabled)) throw new Error(await page.evaluate(() => document.getElementById('note').textContent)); return Date.now() - from; };
try {
  for (const light of (o.light ?? 'golden,night').split(',')) {
    const browser = await launch(chromium, { gpu: o.gpu, backend: 'webgpu', headless: !o.windowed }), r = (all[light] = { size: `${width}x${height}`, flags: o.flags ?? 'as players get it', share: o.share });
    const open = async (query) => { const page = await browser.newPage({ viewport: { width, height } }); await witness(page); listen(page, (p) => problems.push(`${light}: ${p}`)); await page.addInitScript(clock); const took = await opened(page, `${site.url}/?${query}${o.gpu || !query.includes('debug') ? '' : '&far=256'}&light=${light}${o.flags === undefined ? '' : `&flags=${o.flags}`}${o.share ? `&share=${o.share}` : ''}`); const real = await seen(page); if (o.gpu || query.includes('backend')) demand(real, { backend: 'webgpu', gpu: !!o.gpu }); r.card = real.card; return [page, took, real.backend]; };
    try {
      const [page, took] = await open('debug&seed=1&backend=webgpu'); r.opened = took; r.land = await page.evaluate(() => rage.land);
      if (seconds) {
        // Going round and round with the keys held, from the start of the run.
        await page.waitForTimeout(Math.min(12_000, seconds * 1000)); r.menu = await during(page, Math.min(6, seconds)); await page.evaluate(() => rage.begin()); await page.keyboard.down('KeyW'); await page.keyboard.down('KeyA'); await page.waitForTimeout(5000); r.donuts = await during(page, seconds); await page.screenshot({ path: join(out, `${light}-donuts.png`), timeout: 90_000 }); await page.keyboard.press('KeyC'); await page.waitForTimeout(1000); r.fromHigh = await during(page, Math.min(8, seconds)); await page.screenshot({ path: join(out, `${light}-high.png`), timeout: 90_000 }); await page.keyboard.press('KeyC'); await page.keyboard.up('KeyW'); await page.keyboard.up('KeyA'); await page.keyboard.press('Escape'); r.paused = await page.evaluate(() => rage.phase); await page.evaluate(() => { document.querySelector('#start + button').click(); });
      }
      if (places.length) r.parts = await parts(page); await page.close();
      if (seconds) { const [game, , backend] = await open('paint=ember'); await game.waitForTimeout(Math.min(4000, seconds * 1000)); await game.click('#start'); r.flight = await during(game, 5); await game.keyboard.down('KeyW'); await game.keyboard.down('KeyD'); await game.waitForTimeout(Math.min(14_000, seconds * 1000)); r.asPlayers = { backend, ...(await during(game, seconds)), drawn: await game.evaluate(() => { const c = document.getElementById('view'); return `${c.width}x${c.height}`; }), score: await game.evaluate(() => document.getElementById('score').textContent) }; await game.close(); }
      if (o.play) { const [game] = await open('debug&seed=1&backend=webgpu'); r.play = await play(game, light); await game.close(); o.play = false; }
    } catch (e) { problems.push(`${light}: ${e.stack}`); } finally { await browser.close(); }
    console.log(light, JSON.stringify(r, null, 1));
  }
} finally { site.stop(); writeFileSync(join(out, 'speed.json'), JSON.stringify({ all, problems }, null, 1)); }
if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
