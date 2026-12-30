// Uses the built game as a person does: the buttons, the keyboard, the pause and the saved game.
// node e2e/keys.mjs [--backend=webgpu|webgl2] [--gpu]
import assert from 'node:assert/strict';
import { launch, listen, options, seen, serve, witness } from './browser.mjs';

const { gpu = false, backend = 'webgpu' } = options({ gpu: true, backend: ['webgpu', 'webgl2'] });
const server = await serve(), url = `${server.url}/?debug&backend=${backend}`, browser = await launch({ gpu, backend });
const page = await browser.newPage({ viewport: { width: 480, height: 300 } }), errors = []; page.setDefaultTimeout(240000);
await witness(page); listen(page, (e) => errors.push(e));
const ready = () => page.waitForFunction(() => window.lastIce && !document.getElementById('start').disabled, null, { timeout: 240000 });
const game = (f) => page.evaluate(`(() => { const g = window.lastIce.game; return ${f}; })()`);
await page.goto(url);
// Nothing can be chosen, or erased, before the first level is there.
await page.waitForFunction(() => /^(Loading|Preparing)/.test(document.getElementById('start').textContent)); assert.ok(await page.evaluate(() => [...document.querySelectorAll('#levels button, #quality, #start')].every((b) => b.disabled)), 'the buttons wait');
await ready();
await page.click('#quality'); assert.equal(await page.textContent('#quality'), 'Low graphics');
await page.click('#start');
assert.equal(await page.isHidden('#menu'), true);
const z = await game('g.pos[2]');
await page.keyboard.down('KeyW');
await page.waitForFunction((from) => window.lastIce.game.pos[2] > from + 2, z);
await page.keyboard.down('Space');
await page.waitForFunction(() => window.lastIce.game.mode === 'air');
await page.keyboard.up('Space'); await page.keyboard.up('KeyW');
await page.waitForFunction(() => ['ground', 'swim'].includes(window.lastIce.game.mode));
await page.keyboard.press('KeyQ', { delay: 300 });
assert.ok(await game('g.roaring > 0'), 'Q roars');
await page.keyboard.press('Escape');
assert.equal(await page.isVisible('#menu'), true);
const held = await game('g.time'); await page.waitForTimeout(800); assert.equal(await game('g.time'), held, 'a pause stops the game');
// Counts what one picture costs.
const measure = () => page.evaluate(async () => { const { renderer } = window.lastIce; const { render } = renderer.info, from = [render.drawCalls, render.triangles]; await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); return { calls: render.drawCalls, triangles: render.triangles, from }; });
const cost = [await measure()];
// A save survives a reload.
await page.evaluate(() => { const g = window.lastIce.game, s = { ...g.save(), checkpoint: 'hall', hearts: ['heart-water'] }; localStorage.setItem('last-ice-1', JSON.stringify({ save: s, low: true })); });
await page.reload(); await ready();
assert.equal(await page.textContent('#start'), 'Continue');
assert.deepEqual(await game('g.carried'), ['heart-water']);
await page.click('#level-2'); assert.match(await page.textContent('#level-2'), /Erase/); const began = Date.now(); await page.click('#level-2');
assert.deepEqual(await game('[g.carried.length, g.level.id]'), [0, 2]);
await page.evaluate(() => { const g = window.lastIce.game; g.pos.splice(0, 3, 0, 17.01, 45); });
await page.waitForFunction(() => document.getElementById('menu').hidden); const started = await game('g.time'); await page.waitForFunction((t) => window.lastIce.game.time > t + 0.3, started);
assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('last-ice-1')).save?.level), 2, 'a reload comes back to level 2');
console.log('level 2 was there after', Date.now() - began, 'ms');
cost.push(await measure());
assert.equal((await seen(page)).backend, backend); assert.deepEqual(errors, []);
console.log('keys, pause and saving work', JSON.stringify(cost));
await browser.close(); server.stop(); process.exit(0);
