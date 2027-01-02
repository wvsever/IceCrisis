/**
 * The built game at the sizes of phones, in Chromium with touch. Usage:
 *   node e2e/phone.mjs [folder] [--part=layout|drive|thumbs|motion|finish|life] [--backend=webgpu|webgl2] [--build=dist]
 * Without `--part` all of them run, one after the other; they do not need each other, so they may also run at the same time.
 * This is not a phone: it says nothing about Safari, real sensors, heat or speed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { files, launch, listen, options, seen, witness } from '../../../arctic-engine/e2e/browser.ts';

const o = options({ part: ['layout', 'drive', 'thumbs', 'motion', 'finish', 'life'], backend: ['webgpu', 'webgl2'], build: 'text' }), out = o.words[0] ?? 'test-results/phone', backend = o.backend ?? 'webgpu';
/** What the page gets, in CSS pixels. In Safari the bars take some of the screen. `edge`: what the notch and the home bar cover, as left, top, right and bottom. */
const PHONES = {
  'iphone-landscape': { width: 852, height: 393, edge: [59, 0, 59, 21] },
  'iphone-safari-landscape': { width: 734, height: 343, edge: [0, 0, 0, 21] },
  'small-iphone-landscape': { width: 667, height: 325, edge: [0, 0, 0, 0] },
  'android-landscape': { width: 915, height: 412, edge: [32, 0, 0, 0] },
  'iphone-portrait': { width: 393, height: 852, edge: [0, 59, 0, 34] },
};
mkdirSync(out, { recursive: true });
const site = await files(o.build ?? 'dist'), browser = await launch(chromium, { backend }), receipt = { backend, parts: {} };
let bad = 0; const fail = (why) => { bad++; console.error(`WRONG  ${why}`); }, check = (good, why) => { if (!good) fail(why); return good; };

const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3], over = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const PADS = ['pad-pause', 'pad-view', 'pad-back', 'pad', 'pad-hand', 'pad-brake', 'pad-gas'];
/** How far the car has turned to the left, in radians. */
const turnOf = (a, b) => Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
/** Fingers on the glass, by name. `cancel` is what the phone does when it takes them for itself. */
async function hands(page) {
  const cdp = await page.context().newCDPSession(page), down = new Map(), ids = []; const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...down.entries()].map(([n, p]) => ({ ...p, id: ids.indexOf(n) })) });
  return {
    async down(id) { const b = await page.locator(`#${id}`).boundingBox(); if (!ids.includes(id)) ids.push(id); down.set(id, { x: b.x + b.width / 2, y: b.y + b.height / 2 }); await send('touchStart'); },
    async slide(id, x) { const p = down.get(id); down.set(id, { x: p.x + x, y: p.y }); await send('touchMove'); },
    /* Chromium lets go of the fingers that are named in the end. */ async up(id) { const p = down.get(id); down.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ ...p, id: ids.indexOf(id) }] }); },
    async cancel() { down.clear(); await send('touchCancel'); },
  };
}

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
const state = (page) => page.evaluate(() => { const c = rally.run.car; return { phase: rally.phase, tick: rally.run.tick, s: rally.run.s, resets: rally.run.resets, mode: rally.input.mode, keys: { ...rally.input.keys }, yaw: c.yaw, steer: c.steer, speed: Math.hypot(c.vx, c.vz), ahead: c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw) }; });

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
      for (const how of ['thumb', 'motion']) {
        const { boxes, canvas } = await page.evaluate(([ids, tilt]) => { document.documentElement.classList.toggle('tilt', tilt); const box = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom].map(Math.round); }; return { canvas: box('view'), boxes: Object.fromEntries(ids.map((id) => [id, box(id)])) }; }, [['calls', 'clock', 'split', 'gap', 'dash', 'way', ...PADS.filter((id) => id !== 'pad' || how === 'thumb')], how === 'motion']);
        // The road before the car, from under the notes to its roof. What stands beside or on the car itself is not in this.
        const all = Object.entries(boxes), road = [width * 0.33, height * 0.36, width * 0.67, height * 0.55], here = `${name}, ${how}`; found[name][how] = boxes; check(String(canvas) === String([0, 0, width, height]), `${here}: the picture is ${canvas}`);
        for (const [id, b] of all) { check(inside(b, safe), `${here}: ${id} is off the screen or under the notch: ${b}`); check(!over(b, road), `${here}: ${id} covers the road: ${b}`); }
        for (const [id, [x, y, right, bottom]] of all) if (PADS.includes(id)) { check(right - x >= 44 && bottom - y >= 44, `${here}: ${id} is too small for a thumb: ${boxes[id]}`); check(await page.evaluate(([id, x, y]) => !!document.elementFromPoint(x, y)?.closest(`#${id}`), [id, (x + right) / 2, (y + bottom) / 2]), `${here}: ${id} cannot be touched`); }
        all.forEach(([a, p], n) => { for (const [b, q] of all.slice(n + 1)) check(!over(p, q), `${here}: ${a} and ${b} are over each other: ${p} and ${q}`); });
      }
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
    await page.setViewportSize({ width: 393, height: 660 }); await page.waitForTimeout(300); await page.setViewportSize({ width: 734, height: 343 }); await page.waitForTimeout(300);
    const turned = await page.evaluate(() => { const c = document.getElementById('view'); return [c.width, c.height, rally.camera.aspect, innerWidth, innerHeight]; }); check(Math.abs(turned[2] - turned[3] / turned[4]) < 0.01 && turned[0] === turned[3] && turned[1] === turned[4], `after turning the phone the picture is ${turned}`);
    return { found, ...(await close('drive')) };
  },
  /** Thumbs on the glass: more than one at a time, and nothing stays pressed that is not held. */
  async thumbs() {
    const { page, close } = await phone(); await open(page); await blind(page); const hand = await hands(page), found = {}, place = () => page.evaluate(() => { rally.put(300, 12); rally.hold(false); });
    await page.locator('#start').tap(); await place();
    for (const [name, x] of [['right', 50], ['left', -50]]) {
      await hand.down('pad-gas'); await hand.down('pad'); await place(); const before = await state(page); await hand.slide('pad', x); await ticks(page, 45); const now = await state(page); found[name] = { turned: turnOf(before, now), ...now };
      check(now.mode === 'touch' && now.keys.gas === 1 && now.keys.wheel * x > 0 && turnOf(before, now) * -x > 0, `gas and the thumb to the ${name} together: ${JSON.stringify(found[name])}`);
      await hand.up('pad'); await ticks(page, 30); const free = await state(page); check(free.keys.wheel === 0 && free.keys.gas === 1, `the pad is let go, and the keys are ${JSON.stringify(free.keys)}`); await hand.up('pad-gas');
    }
    await hand.down('pad-gas'); await hand.down('pad'); await hand.slide('pad', 50); await ticks(page, 20); await hand.cancel(); await ticks(page, 30); const lost = await state(page); check(!lost.keys.gas && !lost.keys.wheel, `after the phone took the fingers the keys are ${JSON.stringify(lost.keys)}`);
    await place(); await hand.down('pad-gas'); await hand.down('pad-brake'); await ticks(page, 45); const slow = await state(page); check(slow.keys.brake === 1 && slow.speed < 11, `gas and brake together give ${slow.speed} m/s`); await hand.up('pad-brake'); await hand.up('pad-gas');
    await hand.down('pad-hand'); await ticks(page, 10); check((await state(page)).keys.hand, 'the handbrake does not hold'); await hand.up('pad-hand');
    await place(); await page.locator('#pad-back').tap(); await ticks(page, 20); found.reset = (await state(page)).resets; check(found.reset === 1, `a tap on Reset puts the car back ${found.reset} times`);
    // A pause with a finger on the gas: after it the finger has to come down again.
    await place(); await hand.down('pad-gas'); await ticks(page, 10); await page.evaluate(() => document.getElementById('pad-pause').click()); check((await state(page)).phase === 'paused', 'Pause does not pause'); await page.evaluate(() => document.getElementById('start').click()); await ticks(page, 10); const on = await state(page); check(on.phase === 'run' && !on.keys.gas, `after the pause the gas is ${on.keys.gas}`); await hand.up('pad-gas');
    // Upright the run stands still, and lying down it goes on without the finger from before.
    await place(); await hand.down('pad-gas'); await ticks(page, 10); await page.setViewportSize({ width: 343, height: 734 }); await page.waitForTimeout(300); const stood = await state(page); await page.waitForTimeout(400);
    check((await state(page)).tick === stood.tick && (await page.locator('#turn').isVisible()), 'upright the run goes on, or nobody asks to turn the phone'); await page.setViewportSize({ width: 734, height: 343 }); await ticks(page, 10); const back = await state(page); check(back.phase === 'run' && !back.keys.gas, `after turning the phone the gas is ${back.keys.gas}`); await hand.up('pad-gas');
    await page.keyboard.down('KeyD'); await ticks(page, 30); const keys = await state(page); check(keys.mode === 'keys' && keys.keys.wheel > 0, 'a keyboard on a phone does not steer'); await page.keyboard.up('KeyD');
    check(await page.evaluate(() => !scrollX && !scrollY && !document.scrollingElement.scrollTop && visualViewport.scale === 1), 'the page was scrolled or made larger by the thumbs');
    return { found, ...(await close('thumbs')) };
  },
  /** The phone as a wheel, with made-up samples: both ways of lying on its side, leaning back, a crooked middle, and a sensor that is refused, missing or falls silent. */
  async motion() {
    const { page, close } = await phone(), found = {};
    await page.addInitScript(() => {
      // `side`: 1 when the phone was turned to the left to lie down, -1 to the right. `left`: degrees further to the left. `lean`: degrees back from upright.
      window.hand = { side: 1, left: 0, lean: 30, on: true, answer: 'granted', asked: [] }; const R = Math.PI / 180;
      DeviceOrientationEvent.requestPermission = () => { hand.asked.push(navigator.userActivation.isActive); return Promise.resolve(hand.answer); };
      setInterval(() => { if (!hand.on) return; const a = (hand.side * 90 + hand.left) * R, f = Math.cos(hand.lean * R), x = f * Math.sin(a), y = f * Math.cos(a), beta = Math.asin(y); dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 77, beta: beta / R, gamma: Math.asin(Math.max(-1, Math.min(1, -x / Math.cos(beta)))) / R })); }, 16);
    });
    await open(page); await blind(page); const set = (o) => page.evaluate((o) => void Object.assign(hand, o), o), place = () => page.evaluate(() => { rally.put(300, 12); rally.hold(false); }), words = () => page.locator('#steer-words').innerText(), ask = () => page.locator('#motion').tap();
    await set({ answer: 'denied' }); await ask(); await page.waitForTimeout(100); found.denied = await words(); check(/not allowed/.test(found.denied), `refused, and it says "${found.denied}"`);
    await set({ answer: 'granted', on: false }); await ask(); await page.waitForTimeout(1900); found.none = await words(); check(/sends no motion/.test(found.none), `without a sensor it says "${found.none}"`);
    await page.locator('#start').tap(); await place(); await ticks(page, 5); check((await state(page)).mode === 'touch', 'without a sensor the thumb does not steer'); await page.evaluate(() => document.getElementById('pad-pause').click());
    await set({ on: true }); await ask(); await page.waitForFunction(() => rally.input.live, null, { timeout: 5000 }).catch(() => fail('the sensor does not start')); found.asked = await page.evaluate(() => hand.asked); check(found.asked.length === 3 && found.asked.every(Boolean), `asked for the sensor outside a tap: ${found.asked}`);
    for (const side of [1, -1]) {
      // Held 8 degrees crooked while it counts down: that is the middle.
      await set({ side, left: 8 }); await page.evaluate(() => { rally.begin(); rally.run.tick = -20; rally.hold(false); }); await ticks(page, 25); await place(); const wheel = async (left, lean = 30) => { await set({ left: 8 + left, lean }); await ticks(page, 40); return (await state(page)).keys.wheel; };
      const w = found[`side ${side}`] = { middle: await wheel(0), shake: await wheel(2), left: await wheel(20), leant: await wheel(20, 55), full: await wheel(50), right: await wheel(-20), fullRight: await wheel(-50) };
      check(w.middle === 0 && w.shake === 0, `side ${side}: held still it steers ${w.middle} and ${w.shake}`); check(w.left < -0.15 && w.right > 0.15 && Math.abs(w.left + w.right) < 0.03, `side ${side}: 20 degrees give ${w.left} and ${w.right}`); check(Math.abs(w.left - w.leant) < 0.03, `side ${side}: leaning back changes ${w.left} to ${w.leant}`); check(w.full === -1 && w.fullRight === 1, `side ${side}: 50 degrees give ${w.full} and ${w.fullRight}`);
      await set({ left: 8, lean: 30 }); await ticks(page, 20); await place(); const before = await state(page); await set({ left: 33 }); await ticks(page, 40); const now = await state(page); w.turned = turnOf(before, now); check(now.mode === 'motion' && w.turned > 0.02, `side ${side}: to the left the car turns by ${w.turned}`);
    }
    const hands2 = await hands(page); await set({ left: 8 }); await place(); await hands2.down('pad-gas'); await hands2.down('pad-brake'); await ticks(page, 10); const both = await state(page); check(both.keys.gas === 1 && both.keys.brake === 1, 'with motion the pedals do not work'); await hands2.up('pad-brake');
    await set({ on: false }); await page.waitForFunction(() => rally.phase === 'paused', null, { timeout: 8000 }).catch(() => fail('a silent sensor does not pause the run')); found.silent = await words(); check(/stopped/.test(found.silent), `a silent sensor says "${found.silent}"`); await hands2.up('pad-gas');
    return { found, ...(await close('motion')) };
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
    return { found, ...(await close('life', null)) };
  },
};
try {
  for (const [name, part] of Object.entries(PARTS)) { if (o.part && o.part !== name) continue; const t = Date.now(); try { receipt.parts[name] = await part(); } catch (e) { fail(`${name}: ${e.stack ?? e}`); } console.log(name, `${((Date.now() - t) / 1000).toFixed(1)} s`); }
} finally { await browser.close(); site.stop(); writeFileSync(join(out, `receipt${o.part ? `-${o.part}` : ''}.json`), JSON.stringify(receipt, null, 1)); }
if (bad) process.exitCode = 1; else console.log('Good');
