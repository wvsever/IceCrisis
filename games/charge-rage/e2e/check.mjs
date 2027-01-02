/**
 * Opens the built game in a real browser, lets the truck drive, and looks at the pictures. Usage:
 *   node e2e/check.mjs [folder] [--gpu] [--backend=webgpu|webgl2] [--build=dist] [--light=golden] [--only=start,..] [--whole] [--size=1280x720] [--flags=steady, or --flags= for none]
 * Software drawing shows which backend really runs, and nothing about speed. `--whole` also drives a run to its end and plays its replay.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { files, launch, listen, options, seen, witness } from '../../../arctic-engine/e2e/browser.ts';

const o = options({ gpu: true, backend: ['webgpu', 'webgl2'], build: 'text', light: ['day', 'golden', 'dusk', 'night'], only: 'text', whole: true, size: 'text', far: 'text', flags: 'text' }), out = o.words[0] ?? 'test-results/check', backend = o.backend ?? 'webgpu', [width, height] = (o.size ?? '1280x720').split('x').map(Number);
mkdirSync(out, { recursive: true });
const site = await files(o.build ?? 'dist'), browser = await launch(chromium, { gpu: o.gpu, backend }), page = await browser.newPage({ viewport: { width, height } }), errors = [];
/** Name, and what happens before the picture. */
const VIEWS = {
  start: () => { rage.begin(); rage.drive(182); },
  donut: () => { rage.put(6, -6, 0, 6); rage.drive(330, { given: { gas: 1, wheel: 1 } }); },
  charger: () => { rage.put(6, 8, 0, 9); rage.drive(56, { given: { gas: 1 } }); },
  bear: () => { rage.put(-8, 2, 2.6, 5); rage.drive(40, { given: { gas: 0.5 } }); rage.look(-5.2, 3.6, 1.7, 42); },
  truck: () => { rage.put(10, -6, -2.4, 4); rage.drive(40, { given: { gas: 0.4 } }); rage.look(6.2, 3.4, 0.9, 40); },
  side: () => { rage.put(10, -6, -2.4, 4); rage.drive(40, { given: { gas: 0.4 } }); rage.look(0.2, 7, 1.0, 40); },
  rear: () => { rage.put(10, -6, -2.4, 4); rage.drive(8, { given: {} }); rage.look(-6, 3, 1.5, 38); },
  'rear-above': () => { rage.put(10, -6, -2.4, 4); rage.drive(8, { given: {} }); rage.look(-7, 0.8, 6.0, 40); },
  'pickup-front': () => { rage.put(10, -6, -2.4, 0); rage.drive(8, { given: {} }); rage.look(7.5, 0, 0.9, 40); },
  'pickup-overhead': () => { rage.put(10, -6, -2.4, 0); rage.drive(8, { given: {} }); rage.look(0.1, 0, 9.0, 40); },
  'pickup-front-detail': () => { rage.put(10, -6, -2.4, 0); rage.drive(8, { given: {} }); rage.look(4.0, 1.5, 0.65, 30); },
  // Keep the historical body-centred crop available for explicit comparison, outside the eight-view profile.
  'pickup-body-detail': () => { rage.put(10, -6, -2.4, 0); rage.drive(8, { given: {} }); rage.look(1.7, 3.2, 0.05, 29); },
  'pickup-wheel-detail': () => { rage.put(10, -6, -2.4, 0); rage.drive(8, { given: {} }); const { from, to, fov } = rage.wheelView(); rage.see(from, to, fov); },
  office: () => { rage.put(6, 2, 0.3, 5); rage.drive(30, { given: { gas: 0.3 } }); rage.see([24, 6.8, -14], [0, 5.8, 24], 56); },
  slope: () => { rage.put(8, -2, 1.6, 4); rage.drive(30, { given: { gas: 0.3 } }); rage.see([-27, 4.2, -21], [14, 3.2, 6], 58); },
  trees: () => { rage.put(4, -4, 2.6, 4); rage.drive(30, { given: { gas: 0.3 } }); rage.see([-8, 5.6, 15], [12, 6.6, -30], 62); },
  cook: () => { rage.put(4, 12, -2, 2); rage.drive(60, { given: {} }); rage.dinner(3); rage.see([1.2, 10, 18.6], [-2.1, 9.4, 24.2], 40); },
  fetch: () => { rage.put(4, 12, -2, 2);  rage.drive(60, { given: {} }); rage.dinner(34.2); rage.see([-7.4, 10.1, 19.6], [-4.9, 9.1, 24.6], 40); },
  walk: () => { rage.put(4, 12, -2, 2);  rage.drive(60, { given: {} }); rage.dinner(39.5); rage.see([0.6, 10.4, 18.4], [-1.2, 8.9, 25.6], 46); },
  chop: () => { rage.put(4, 12, -2, 2);  rage.drive(60, { given: {} }); rage.dinner(47.3); rage.see([3.4, 10.3, 20.2], [1.5, 9.1, 25.8], 38); },
  serve: () => { rage.put(4, 12, -2, 2);  rage.drive(60, { given: {} }); rage.dinner(21); rage.see([3.9, 10.2, 20], [1.6, 9.2, 25.8], 40); },
  garage: () => { rage.put(18.1, 15, 0, 3); rage.drive(80, { given: { gas: 0.2 } }); rage.see([27, 9.8, 10], [12, 2.8, 25], 50); },
  high: () => { rage.chase.view = 'high'; rage.put(0, -6, 1, 6); rage.drive(300, { given: { gas: 1, wheel: -1 } }); rage.chase.view = 'behind'; },
};
/** Waits for the graphics card first: in software it is far behind. */
const picture = async (name) => { await page.evaluate(() => rage.settle()); await page.screenshot({ path: join(out, `${name}.png`), timeout: 180_000 }); };
let bad = 0; const fail = (why) => { bad++; console.error(`WRONG  ${why}`); };
try {
  await witness(page); listen(page, (p) => errors.push(p)); await page.goto(`${site.url}/?debug&seed=1&backend=${backend}&still${o.far ? `&far=${o.far}` : o.gpu ? '' : '&far=256'}&light=${o.light ?? 'golden'}${o.flags === undefined ? '' : `&flags=${o.flags}`}`);
  await page.waitForFunction(() => window.rage?.graphics.ready || window.rage?.graphics.failure, null, { timeout: 600_000, polling: 500 });
  const opened = await page.evaluate(() => rage.graphics); if (opened.failure) throw new Error(opened.failure);
  console.log(`${opened.backend} on ${opened.gpu}`); if (opened.backend !== backend) fail(`drawn with ${opened.backend}`);
  const wanted = (name) => !o.only || o.only.split(',').includes(name), receipt = { opened, land: await page.evaluate(() => rage.land), views: {} };
  if (wanted('menu')) { await page.evaluate(() => rage.drive(260)); await picture('menu'); }
  for (const [name, run] of Object.entries(VIEWS)) {
    if (!wanted(name) || (!o.only && name.startsWith('pickup-'))) continue; const t = Date.now(); if (name !== 'start') await page.evaluate(() => rage.begin());
    await page.evaluate(run); if (/rage\.(see|look)\(/.test(String(run))) await page.evaluate(async () => { for (let n = 0; n < 2; n++) await new Promise((done) => { requestAnimationFrame(done); }); rage.again(); });
    // A picture that is built from several needs those first; fewer when everything is gone through, which takes long without a graphics card.
    await page.evaluate(async (count) => { if (rage.graphics.share < 1) for (let n = 0; n < count; n++) { rage.again(); if (n % 4 === 3) await rage.settle(); } }, o.whole ? 8 : 24);
    await picture(name); receipt.views[name] = await page.evaluate(() => ({ tick: rage.run.tick, x: rage.run.car.x, z: rage.run.car.z, score: rage.run.score, turns: rage.run.turns, chargers: rage.run.chargers.map((c) => c.state) }));
    if (name === 'pickup-wheel-detail') {
      const framing = await page.evaluate(() => {
        const { to, radius } = rage.wheelView(), camera = rage.camera;
        camera.updateMatrixWorld();
        const centre = camera.position.clone().fromArray(to), ndc = centre.clone().project(camera);
        const distance = centre.distanceTo(camera.position);
        const halfFov = Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.min(1, camera.aspect));
        const marginRadians = halfFov - Math.asin(radius / distance);
        return { position: camera.position.toArray(), target: to, ndc: ndc.toArray(), fov: camera.fov, aspect: camera.aspect, radius, distance, marginRadians };
      });
      receipt.views[name].framing = framing;
      if (!(Math.abs(framing.ndc[0]) < 0.02 && Math.abs(framing.ndc[1]) < 0.02 && framing.ndc[2] >= -1 && framing.ndc[2] <= 1 && framing.distance > framing.radius && framing.marginRadians > 0.08)) fail('front-right wheel inspection is off-centre or has insufficient nominal radial clearance');
    }
    console.log(name, JSON.stringify(receipt.views[name]), `${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
  if (receipt.views.donut && !receipt.views.donut.turns) fail('a donut gave no turn');
  if (receipt.views.charger && receipt.views.charger.chargers.every((c) => c === 'up')) fail('the charger still stands');
  // With real keys and the clock of the page, in a small window and without the ground, which software draws too slowly to drive on.
  if (wanted('keys')) {
    await page.setViewportSize({ width: 160, height: 90 }); await page.evaluate(() => { rage.world.ground.root.visible = false; rage.begin(); rage.hold(false); }); await page.keyboard.down('KeyW');
    await page.waitForFunction(() => rage.run.tick > 90, null, { timeout: 90_000, polling: 300 }).catch(() => {}); const going = await page.evaluate(() => ({ phase: rage.phase, speed: Math.hypot(rage.run.car.vx, rage.run.car.vz), tick: rage.run.tick })); await page.keyboard.up('KeyW');
    await page.keyboard.press('Escape'); const paused = await page.evaluate(() => rage.phase); receipt.keys = { ...going, paused }; console.log('keys', JSON.stringify(receipt.keys)); if (going.phase !== 'run' || going.speed < 2 || paused !== 'paused') fail('the keys do not drive the truck'); await page.evaluate(() => { rage.hold(true); rage.world.ground.root.visible = true; }); await page.setViewportSize({ width, height });
  }
  if (o.whole) { const end = await page.evaluate(() => { rage.begin(); const r = rage.drive(60 * 93 + 200, { every: 60 * 20 }), log = rage.log(); return { ...r, replay: rage.check(log), cheat: rage.check({ ...log, score: log.score + 100 }) }; }); receipt.whole = end; console.log('whole', JSON.stringify(end)); if (end.replay !== 'good' || end.cheat === 'good' || !end.score) fail('the run and its replay do not agree'); }
  receipt.witness = await seen(page); receipt.errors = errors; if (errors.length) fail(errors.join('\n')); writeFileSync(join(out, 'receipt.json'), JSON.stringify(receipt, null, 1)); console.log(JSON.stringify(receipt.witness));
} finally { await browser.close(); site.stop(); }
if (bad) process.exitCode = 1; else console.log('Good');
