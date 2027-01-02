/**
 * The built game at the sizes of phones, in Chromium with touch. Usage:
 *   node e2e/phone.mjs [folder] [--part=layout|drive|finish|life] [--backend=webgpu|webgl2] [--build=dist]
 * Without `--part` all of them run, one after the other; they do not need each other, so they may also run at the same time.
 * This is not a phone: it says nothing about Safari, real sensors, heat or speed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { files, launch, listen, options, seen, witness } from '../../../arctic-engine/e2e/browser.ts';

const o = options({ part: ['layout', 'drive', 'finish', 'life'], backend: ['webgpu', 'webgl2'], build: 'text' }), out = o.words[0] ?? 'test-results/phone', backend = o.backend ?? 'webgpu';
/** What the page gets, in CSS pixels. In Safari the bars take some of the screen. `edge`: what the notch and the home bar cover, as left, top, right and bottom. */
/** Defects that are known, as the check says them. They are told, and do not fail. One that is mended has to go from here. */
const KNOWN = ['hidden: the run is not paused'];
const PHONES = {
  'iphone-landscape': { width: 852, height: 393, edge: [59, 0, 59, 21] },
  'iphone-safari-landscape': { width: 734, height: 343, edge: [0, 0, 0, 21] },
  'small-iphone-landscape': { width: 667, height: 325, edge: [0, 0, 0, 0] },
  'android-landscape': { width: 915, height: 412, edge: [32, 0, 0, 0] },
  'iphone-portrait': { width: 393, height: 852, edge: [0, 59, 0, 34] },
};
mkdirSync(out, { recursive: true });
const site = await files(o.build ?? 'dist'), browser = await launch(chromium, { backend }), receipt = { backend, parts: {} };
let bad = 0; const met = new Set(), fail = (why) => { if (KNOWN.includes(why)) { met.add(why); console.log(`KNOWN  ${why}`); } else { bad++; console.error(`WRONG  ${why}`); } }, check = (good, why) => { if (!good) fail(why); return good; };

const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3], over = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** A new phone with nothing kept on it. A gamepad is there when a check puts one in `window.pad`. */
async function phone(size = PHONES['iphone-safari-landscape']) {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true }), page = await context.newPage(), errors = [];
  await witness(page); listen(page, (p) => errors.push(p)); await page.addInitScript(() => { window.pad = null; navigator.getGamepads = () => [window.pad]; });
  return { page, async close(name, asked = backend) { const real = await seen(page); if (asked && real.backend !== asked) fail(`${name}: drawn with ${real.backend}`); if (errors.length || real.errors.length) fail(`${name}: ${[...errors, ...real.errors].join('\n')}`); await context.close(); return real; } };
}
/** Opens the game with the handle for checks. It stands still until `rally.hold(false)`. */
async function open(page) { await page.goto(`${site.url}/?debug&backend=${backend}&still&light=evening&stage=frozen-fjord`); await ready(page); const { failure } = await page.evaluate(() => rally.graphics); if (failure) throw new Error(failure); }
const ready = (page) => page.waitForFunction(() => (window.rally ? rally.graphics.ready || rally.graphics.failure : !document.getElementById('start').disabled), null, { timeout: 300_000, polling: 300 });
/** From here on only the rules, the input and the page count: software draws too slowly to drive. */
const blind = (page) => page.evaluate(() => { rally.world.draw = () => {}; });
const ticks = async (page, n) => { const from = await page.evaluate(() => rally.run.tick); await page.waitForFunction((to) => rally.run.tick >= to, from + n, { timeout: 60_000, polling: 50 }); };
const state = (page) => page.evaluate(() => { const c = rally.run.car; return { phase: rally.phase, tick: rally.run.tick, s: rally.run.s, yaw: c.yaw, steer: c.steer, speed: Math.hypot(c.vx, c.vz), ahead: c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw) }; });

const PARTS = {
  /** The menu can be used on every size, and lying down nothing covers the road. Upright only the menu counts: the game is for a phone that lies down. */
  async layout() {
    const { page, close } = await phone(), found = {}; await open(page); const cdp = await page.context().newCDPSession(page), cover = await page.evaluate(() => /viewport-fit=cover/.test(document.querySelector('meta[name=viewport]').content));
    const hold = async ({ width, height, edge }) => { await page.setViewportSize({ width, height }); const [left, top, right, bottom] = cover ? edge : [0, 0, 0, 0]; /* Without `viewport-fit=cover` the phone itself keeps the page clear of the notch. */ await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left, top, right, bottom } }); await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height]); return [left, top, width - right, height - bottom]; };
    const picture = async (name) => { await page.evaluate(() => { rally.drive(1); return rally.settle(); }); await page.screenshot({ path: join(out, `${name}.png`), timeout: 120_000 }); };
    for (const [name, size] of Object.entries(PHONES)) {
      const safe = await hold(size), menu = await page.evaluate(() => { const m = document.getElementById('menu'), b = document.getElementById('start'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { wide: m.scrollWidth - m.clientWidth, page: document.documentElement.scrollWidth - innerWidth, start: [r.x, r.y, r.right, r.bottom].map(Math.round), hit: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b }; });
      check(menu.wide <= 0 && menu.page <= 0, `${name}: the menu is wider than the screen`); check(menu.hit && inside(menu.start, safe), `${name}: the start cannot be tapped: ${menu.start}`); await picture(`${name}-menu`); found[name] = { menu };
    }
    await hold(PHONES['iphone-landscape']); await page.locator('#start').tap(); check((await state(page)).phase === 'run', 'a tap does not start the stage');
    for (const [name, size] of Object.entries(PHONES)) {
      const { width, height } = size, safe = await hold(size); if (width < height) continue;
      // The fullest the screen gets: four notes, a split, a ghost ahead and a broken car.
      await page.evaluate(() => { rally.put(900, 25); rally.drive(60); const calls = document.getElementById('calls'); while (calls.children.length < 4) calls.append(calls.firstElementChild.cloneNode(true)); document.getElementById('split').textContent = 'Split 2  1:23.45  +0:01.20'; document.getElementById('gap').textContent = '+12.3'; document.getElementById('harm').textContent = 'Engine 62% · Pulls right'; });
      await page.evaluate(() => rally.settle()); await page.screenshot({ path: join(out, `${name}-road.png`), timeout: 120_000 });
      const { boxes, canvas } = await page.evaluate(() => { const box = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom].map(Math.round); }; return { canvas: box('view'), boxes: Object.fromEntries(['calls', 'clock', 'split', 'gap', 'dash', 'way'].map((id) => [id, box(id)])) }; }), all = Object.entries(boxes), road = [width * 0.3, height * 0.45, width * 0.7, height * 0.9];
      found[name].boxes = boxes; check(String(canvas) === String([0, 0, width, height]), `${name}: the picture is ${canvas}`);
      for (const [id, b] of all) { check(inside(b, safe), `${name}: ${id} is off the screen or under the notch: ${b}`); check(!over(b, road), `${name}: ${id} covers the road: ${b}`); }
      all.forEach(([a, p], n) => { for (const [b, q] of all.slice(n + 1)) check(!over(p, q), `${name}: ${a} and ${b} are over each other: ${p} and ${q}`); });
    }
    return { cover, found, ...(await close('layout')) };
  },
  /** Keyboard and gamepad still drive at the size of a phone, and turning the phone does not stop the run. */
  async drive() {
    const { page, close } = await phone(); await open(page); await blind(page); const found = {}, place = () => page.evaluate(() => { rally.put(300, 12); rally.hold(false); });
    await page.locator('#start').tap(); await place(); await page.keyboard.down('KeyW'); await ticks(page, 60); found.gas = await state(page); check(found.gas.speed > 13, `W gives ${found.gas.speed} m/s`);
    await page.keyboard.up('KeyW'); await page.keyboard.down('KeyS'); await ticks(page, 60); found.brake = await state(page); check(found.brake.speed < found.gas.speed - 2, 'S does not brake'); await page.keyboard.up('KeyS');
    await page.keyboard.press('Escape'); const paused = await state(page); await page.waitForTimeout(400); check(paused.phase === 'paused' && (await state(page)).tick === paused.tick, 'the run goes on while paused');
    await page.locator('#start').tap(); await ticks(page, 10); check((await state(page)).phase === 'run', 'the run does not go on after the pause');
    await page.keyboard.press('Backspace'); check((await state(page)).tick < 0, 'Backspace does not start again');
    // A hand on a gamepad: to the right, and then to the left. To the left raises the yaw.
    const hold = (buttons, x = 0) => page.evaluate(([buttons, x]) => { window.pad = { connected: true, mapping: 'standard', axes: [x, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, n) => ({ value: buttons[n] ?? 0, pressed: !!buttons[n] })) }; }, [buttons, x]);
    for (const [name, x] of [['right', 0.6], ['left', -0.6]]) { await hold({ 7: 0.7 }, x); await place(); const before = await state(page); await ticks(page, 45); const now = await state(page), turned = Math.atan2(Math.sin(now.yaw - before.yaw), Math.cos(now.yaw - before.yaw)); found[name] = turned; check(now.speed > 8 && turned * -x > 0.02, `the gamepad to the ${name} turns the car by ${turned}`); }
    await hold({ 6: 1 }); await place(); const fast = (await state(page)).speed; await ticks(page, 45); check((await state(page)).speed < fast - 2, 'the left trigger does not brake');
    await hold({}); await ticks(page, 2); await hold({ 8: 1 }); await page.waitForFunction(() => rally.run.tick < 0, null, { timeout: 10_000 }).catch(() => fail('Back on the gamepad does not start again')); await hold({});
    await place(); await page.setViewportSize({ width: 393, height: 660 }); await ticks(page, 10); await page.setViewportSize({ width: 734, height: 343 }); await page.waitForTimeout(300);
    const turned = await page.evaluate(() => { const c = document.getElementById('view'); return [c.width, c.height, rally.camera.aspect, innerWidth, innerHeight]; }); check(Math.abs(turned[2] - turned[3] / turned[4]) < 0.01 && turned[0] === turned[3] && turned[1] === turned[4], `after turning the phone the picture is ${turned}`);
    return { found, ...(await close('drive')) };
  },
  /** A whole stage to its result, and the record is there when the page is opened again. */
  async finish() {
    const { page, close } = await phone(); await open(page); await blind(page); await page.locator('#start').tap();
    const end = await page.evaluate(() => rally.drive(60 * 400, { every: 3600 })); if (!check(end.finish, 'the stage was not finished')) return { end };
    await page.evaluate(() => rally.hold(false)); await page.waitForFunction(() => rally.phase === 'done', null, { timeout: 60_000, polling: 100 });
    const title = await page.locator('#result-title').innerText(), inside = await page.evaluate(() => { const r = document.getElementById('result-title').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }); check(/^Your time: \d/.test(title) && inside, `the result says "${title}"${inside ? '' : ', off the screen'}`);
    await page.evaluate(() => rally.hold(true)); await open(page); const best = await page.locator('#best').innerText(); check(best.includes(title.replace('Your time: ', '')), `after opening again the best time is "${best}", not "${title}"`);
    await blind(page); await page.locator('#start').tap(); const ghost = await page.evaluate(() => { rally.drive(182 + 120); return document.getElementById('gap').textContent; }); check(ghost !== '', 'the ghost of the best run does not drive');
    return { end, title, best, ghost, ...(await close('finish')) };
  },
  /** As players have it, without `debug`, where the game does not take WebGPU in software and so falls back: another app or a call stops the run, and it waits for a tap. */
  async life() {
    const { page, close } = await phone({ width: 320, height: 150 }); await page.goto(`${site.url}/?light=evening&stage=frozen-fjord`); await ready(page); const found = {}, running = () => page.evaluate(() => document.getElementById('menu').hidden);
    for (const [name, away] of Object.entries({
      blur: () => dispatchEvent(new Event('blur')),
      hidden: () => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState; delete document.hidden; },
    })) {
      await page.evaluate(() => document.getElementById('start').click()); if (!check(await running(), `${name}: the run does not start`)) continue;
      await page.evaluate(away); found[name] = !(await running()) && (await page.locator('#start').innerText()) === 'Go on'; check(found[name], `${name}: the run is not paused`);
    }
    for (const k of KNOWN) check(met.has(k), `this is mended, so take it from KNOWN: ${k}`);
    return { found, ...(await close('life', null)) };
  },
};
try {
  for (const [name, part] of Object.entries(PARTS)) { if (o.part && o.part !== name) continue; const t = Date.now(); try { receipt.parts[name] = await part(); } catch (e) { fail(`${name}: ${e.stack ?? e}`); } console.log(name, `${((Date.now() - t) / 1000).toFixed(1)} s`); }
} finally { await browser.close(); site.stop(); writeFileSync(join(out, `receipt${o.part ? `-${o.part}` : ''}.json`), JSON.stringify(receipt, null, 1)); }
if (bad) process.exitCode = 1; else console.log('Good');
