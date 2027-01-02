/**
 * How fast the built game is on a real graphics card, and which part takes the time. Usage:
 *   node e2e/speed.mjs [folder] [--gpu] [--size=1920x1080] [--seconds=30] [--light=evening,night] [--draws=16] [--places=300,1500,3000,-2500] [--windowed] [--stage=frozen-fjord]
 * The car drives itself at full sharpness. The first seconds are thrown away. About two minutes for each light. `--seconds=0` or `--places=none` leaves out the driving or the parts.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { demand, files, launch, listen, options, seen, witness } from '../../../arctic-engine/e2e/browser.ts';

const o = options({ gpu: true, windowed: true, size: 'text', seconds: 'number', light: 'text', draws: 'number', places: 'text', build: 'text', stage: 'text' }), out = o.words[0] ?? 'test-results/speed', [width, height] = (o.size ?? '1920x1080').split('x').map(Number), seconds = Number(o.seconds ?? 30), draws = Number(o.draws ?? 16), places = (o.places ?? '300,1500,3000,-2500').split(',').map(Number).filter(Boolean);
mkdirSync(out, { recursive: true }); const site = await files(o.build ?? 'dist'), all = {};
const spread = (v) => { const s = [...v].sort((a, b) => a - b), at = (k) => Number((s[Math.min(s.length - 1, Math.floor(s.length * k))] ?? 0).toFixed(1)); return { half: at(0.5), p95: at(0.95), p99: at(0.99), longest: at(1) }; };
/** From what was noted of each picture: when, how long the script took, and where the car was. */
const measured = (log) => {
  const gaps = log.slice(1).map((l, n) => l[0] - log[n][0]), worst = gaps.map((g, n) => ({ ms: Math.round(g), script: Math.round(log[n + 1][1]), s: Math.round(log[n + 1][2]) })).sort((a, b) => b.ms - a.ms).slice(0, 8);
  return { fps: Number(((gaps.length * 1000) / gaps.reduce((a, b) => a + b, 0)).toFixed(1)), between: spread(gaps), script: spread(log.map((l) => l[1])), over20: gaps.filter((g) => g > 20).length, over33: gaps.filter((g) => g > 33.5).length, worst };
};
try {
  for (const light of (o.light ?? 'evening,night').split(',')) {
    const browser = await launch(chromium, { gpu: o.gpu, backend: 'webgpu', headless: !o.windowed });
    try {
      const page = await browser.newPage({ viewport: { width, height } }), errors = [];
      await witness(page); listen(page, (p) => errors.push(p));
      // How long the page itself works on each picture.
      await page.addInitScript(() => { const ask = window.requestAnimationFrame.bind(window), log = (window.__log = []); window.requestAnimationFrame = (f) => ask((now) => {
        const t = performance.now(); f(now); if (!window.__on) return; const took = performance.now() - t, last = log.at(-1);
        // The game and three.js both ask for a call in each picture.
        if (last?.[0] === now) last[1] += took; else log.push([now, took, window.rally?.run.s ?? 0]);
      }); });
      const from = Date.now(); await page.goto(`${site.url}/?debug&backend=webgpu&light=${light}${o.stage ? `&stage=${o.stage}` : ''}`); await page.waitForFunction(() => window.rally?.graphics.ready || window.rally?.graphics.failure, null, { timeout: 300_000 });
      const failure = await page.evaluate(() => rally.graphics.failure); if (failure) throw new Error(failure); const opened = Date.now() - from, real = await seen(page); demand(real, { backend: 'webgpu', gpu: !!o.gpu });
      const drive = async (s, off = 0) => {
        await page.evaluate((off) => { rally.hold(false); rally.auto(!off); rally.begin(); if (off) rally.beside(2500, off); }, off); await page.waitForTimeout(Math.min(4000, s * 500)); await page.evaluate(() => { __log.length = 0; window.__on = true; });
        await page.waitForTimeout(s * 1000); return page.evaluate(() => { window.__on = false; return __log.slice(); });
      };
      let play = null, deep = null, dug = null; if (seconds) {
      await drive(Math.min(12, seconds)); play = measured(await drive(seconds));
      // Full gas in the deep snow, 16 m beside the road; then with the car held in one place while its wheels dig.
      deep = measured(await drive(Math.min(6, seconds), 16)); dug = measured(await drive(Math.min(8, seconds), -16));
      await page.evaluate(() => { rally.hold(true); return rally.settle(); }); await page.screenshot({ path: join(out, `${light}-drive.png`), timeout: 90_000 });
      }
      // One place at a time, without one part of the scene after the other, until the card is through. The whole picture is timed again beside each part.
      const parts = await page.evaluate(async ({ draws, places }) => {
        rally.hold(true); const w = rally.world, { camera } = rally, found = {}, hide = (o) => () => { const was = o.visible; o.visible = false; return () => { o.visible = was; }; };
        const shadow = () => { w.sun.shadow.autoUpdate = false; return () => { w.sun.shadow.autoUpdate = true; }; }, without = { snow: hide(w.ground.root), shadow, powder: hide(w.powder.root), roadside: hide(w.beside.root), sky: hide(w.dome), car: () => { const all = []; w.car.root.traverse((o) => { if (o.isMesh && o.visible) { o.visible = false; all.push(o); } }); return () => { for (const o of all) o.visible = true; }; } };
        const parts = [w.powder.air, w.powder.root].flatMap((g) => g.children.filter((o) => o.material)); for (const o of parts) without[`powder, ${o.material.name || 'rest'}`] = hide(o); w.ground.root.children.forEach((o, n) => { without[`snow, ${['land', 'sea', 'near by'][n]}`] = hide(o); }); delete without['snow, sea'];
        // Layers that lie on each other: together they can cost more than one by one.
        const several = (pick) => () => { const back = parts.filter((o) => pick.test(o.material.name)).map((o) => hide(o)()); return () => back.forEach((b) => b()); }; without['powder, dust and shade'] = several(/now dust/); without['powder, all that is thrown up'] = several(/now dust|grains|Clods/);
        const once = async () => { const t = performance.now(); w.draw(camera); const script = performance.now() - t; await rally.settle(); const d = performance.now() - t; await new Promise((r) => setTimeout(r)); return [d, script]; }, middle = (v) => v.sort((a, b) => a - b)[v.length >> 1];
        // Below zero: beside the road.
        for (const s of places) {
          if (s < 0) { rally.beside(-s, 16); rally.drive(150, { given: { gas: 1 } }); } else { rally.put(s, 22); rally.drive(60); } await rally.settle(); const at = (found[s] = {}); for (let n = 0; n < Math.min(6, draws); n++) await once();
          for (const [name, off] of Object.entries(without)) {
            const whole = [], less = [], script = [], first = off(); for (let n = 0; n < Math.min(2, draws - 1); n++) await once(); first(); for (let n = 0; n < draws; n++) { const [a, b] = await once(); whole.push(a); script.push(b); const back = off(); less.push((await once())[0]); back(); }
            at[name] = { whole: +middle(whole).toFixed(1), without: +middle(less).toFixed(1), script: +middle(script).toFixed(1) };
          }
        }
        return found;
      }, { draws, places });
      all[light] = { card: real.card, size: `${width}x${height}`, opened, play, deep, dug, parts, errors }; console.log(light, JSON.stringify(all[light], null, 1));
    } finally { await browser.close(); }
  }
} finally { site.stop(); writeFileSync(join(out, 'speed.json'), JSON.stringify(all, null, 1)); }
if (Object.values(all).some((a) => a.errors.length)) process.exitCode = 1;
