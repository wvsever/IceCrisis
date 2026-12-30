// Uses the built game as a person does: the buttons, the keyboard, the pause and the saved game.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = createServer((q, r) => { const f = `dist${q.url.split('?')[0].replace(/\/$/, '/index.html')}`; if (!existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); createReadStream(f).pipe(r); }).listen(0);
const url = `http://127.0.0.1:${server.address().port}/?debug`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 480, height: 300 } }), errors = []; page.setDefaultTimeout(240000);
page.on('pageerror', (e) => errors.push(String(e)));
const ready = () => page.waitForFunction(() => window.lastIce && !document.getElementById('start').disabled, null, { timeout: 240000 });
const game = (f) => page.evaluate(`(() => { const g = window.lastIce.game; return ${f}; })()`);
await page.goto(url); await ready();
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
const measure = () => page.evaluate(async () => { const { renderer } = window.lastIce; renderer.info.autoReset = false; await new Promise(requestAnimationFrame); renderer.info.reset(); await new Promise(requestAnimationFrame); return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; });
const cost = [await measure()];
// A save survives a reload.
await page.evaluate(() => { const g = window.lastIce.game, s = { ...g.save(), checkpoint: 'hall', hearts: ['heart-water'] }; localStorage.setItem('last-ice-1', JSON.stringify({ save: s, low: true })); });
await page.reload(); await ready();
assert.equal(await page.textContent('#start'), 'Continue');
assert.deepEqual(await game('g.carried'), ['heart-water']);
await page.click('#level-2'); assert.match(await page.textContent('#level-2'), /Erase/); const began = Date.now(); await page.click('#level-2');
assert.deepEqual(await game('[g.carried.length, g.level.id]'), [0, 2]);
await page.evaluate(() => { const g = window.lastIce.game; g.pos.splice(0, 3, 0, 17.01, 45); });
await page.waitForTimeout(1500);
console.log('level 2 was there after', Date.now() - began, 'ms');
cost.push(await measure());
assert.deepEqual(errors, []);
console.log('keys, pause and saving work', JSON.stringify(cost));
await browser.close(); server.close(); process.exit(0);
