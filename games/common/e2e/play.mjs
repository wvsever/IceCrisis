/**
 * Plays a game on foot in a real browser: node e2e/play.mjs [folder] [--gpu] [--only=PART]
 * Without --gpu it draws in software: that shows which backend really runs and that it draws, nothing about graphics cards or speed.
 * Where WebGPU is asked for, it has to be there; nothing is skipped. Needs a build in dist/.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { drawn, launch, open, seen, serve, SOFTWARE } from './browser.mjs';

/** How WebGPU is taken away before the game starts. */
const WITHOUT = {
  gpu: () => { delete Navigator.prototype.gpu; },
  adapter: () => { GPU.prototype.requestAdapter = async () => null; },
};
/** `late` are the seed and second of a match that is nearly over when it is met. */
export async function play({ name, late }) {
  const words = process.argv.slice(2), gpu = words.includes('--gpu'), folder = resolve(words.find((w) => !w.startsWith('--')) ?? 'test-results/play'); await mkdir(folder, { recursive: true });
  const results = [], pictures = []; let failed = 0;
  const check = (ok, what, detail) => { console.log(ok ? 'ok  ' : 'FAIL', what, ok || detail === undefined ? '' : JSON.stringify(detail)); results.push({ ok: !!ok, what, detail }); if (!ok) failed++; };
  const shot = async (page, id) => { const file = join(folder, `${id}.png`), g = await seen(page); await page.screenshot({ path: file, timeout: 120_000 }); const data = await readFile(file); pictures.push({ file: `${id}.png`, sha256: createHash('sha256').update(data).digest('hex'), bytes: data.length, context: g.context, adapter: g.adapter }); };
  const state = (page) => page.evaluate(() => window.game && { ...window.game.graphics });
  const clean = async (at, id) => { const g = await seen(at.page); check(!at.problems.length && !g.errors.length, `${id}: no errors`, [...at.problems, ...g.errors].slice(0, 5)); };
  /** The ice in the picture has to be the ice of the rules: the same pieces with the same shapes. */
  const ice = async (page, id) => { const wrong = await page.waitForFunction(() => {
    const g = window.game, field = g.pilot.world.field, drawn = g.stage.ice.pieces; if (g.stage.ice.rev !== field.rev) return null;
    const out = field.floes.filter((f) => { const p = drawn.get(f.id); if (!p) return true; p.ice.geometry.computeBoundingBox(); const b = p.ice.geometry.boundingBox, xs = f.shape.filter((_, n) => n % 2 === 0); return Math.abs(b.max.x - Math.max(...xs)) > 0.6 || Math.abs(b.min.x - Math.min(...xs)) > 0.6; }).map((f) => f.id);
    return { out, more: drawn.size - field.floes.length, floes: field.floes.length };
  }, null, { timeout: 60_000 }).then((h) => h.jsonValue()); check(!wrong.out.length && !wrong.more, `${id}: the ice in the picture is the ice of the rules`, wrong); };
  const enter = async (page, who) => { await page.fill('#name', who); await page.click('#enter'); await page.waitForSelector('#lobby:not([hidden])', { timeout: 60_000 }); };
  const begun = (page, ticks = 0) => page.waitForFunction((t) => window.game.pilot?.world?.tick > t, ticks, { timeout: 90_000 });
  const own = gpu ? 'webgpu' : 'webgl2', server = await serve(); let version = '';
  // Every part has a browser of its own, as software graphics are slow to clean up after a page. Two run at a time.
  const only = words.find((w) => w.startsWith('--only='))?.slice(7), parts = [], part = (id, run) => (only && id !== only) || parts.push(Object.assign(async () => { const browser = await launch(gpu); version = browser.version(); try { await run(browser); } catch (e) { check(false, id, String(e).slice(0, 600)); } finally { await browser.close(); } }, { id }));
  try {
    for (const [id, query, without, want, reason] of [
      ['auto', '?debug', null, own, gpu ? 'native-webgpu' : 'software-adapter'], ['webgpu', '?debug&backend=webgpu', null, 'webgpu', 'native-webgpu'], ['webgl2', '?debug&backend=webgl2', null, 'webgl2', 'explicit-webgl2'],
      ['auto without WebGPU', '?debug', 'gpu', 'webgl2', 'api-unavailable'], ['webgpu without WebGPU', '?debug&backend=webgpu', 'gpu', null], ['webgpu without an adapter', '?debug&backend=webgpu', 'adapter', null],
    ]) part(id, async (browser) => {
      const at = await open(browser, `${server.url}/${query}`, { size: { width: 960, height: 540 }, before: WITHOUT[without] }), { page } = at;
      if (want) {
        await drawn(page, 5); const g = await state(page), real = await seen(page);
        check(g.backend === want && real.context === want && g.reason === reason && real.presented > 5, `${id}: draws with ${want}, ${reason}`, { g, real }); if (!gpu) check(SOFTWARE.test(real.adapter ?? '') || SOFTWARE.test(g.gpu), `${id}: is known to be software`, { g, real });
        await shot(page, id.replaceAll(' ', '-')); await clean(at, id);
      } else {
        await page.waitForFunction(() => window.game?.graphics?.failure, null, { timeout: 60_000 }); await page.waitForTimeout(1500); const g = await state(page), real = await seen(page);
        check(real.context !== 'webgl2' && g.backend !== 'webgl2' && !g.frames, `${id}: fails and does not fall back`, { g, real }); check(await page.isDisabled('#enter') && /cannot draw/.test(await page.textContent('#note')), `${id}: the page says so`);
      }
      await at.context.close();
    });
    part('player', async (browser) => { const at = await open(browser, `${server.url}/?backend=${gpu ? 'webgl2' : 'webgpu'}`); await at.page.waitForFunction(() => window.__graphics.presented > 5, null, { timeout: 90_000 }); check((await seen(at.page)).context === own && !(await at.page.evaluate(() => 'game' in window)), 'player: the address does not choose the backend, and shows no tools for checks'); await at.context.close(); });

    part('together', async (browser) => {
      const query = '/?debug&backend=webgpu', a = await open(browser, server.url + query, { size: { width: 800, height: 450 } }); await drawn(a.page); await enter(a.page, 'Nora'); await a.page.waitForFunction(() => location.hash.length > 3);
      // Two players, two browsers: one that draws in software keeps the other waiting too long.
      const other = await launch(gpu); try { const b = await open(other, server.url + query + new URL(a.page.url()).hash, { size: { width: 800, height: 450 } }); await drawn(b.page); await enter(b.page, 'Bo');
      check((await a.page.textContent('#players')).includes('Bo'), 'together: the host sees who comes in'); check(await a.page.isDisabled('#start'), 'together: waits for everyone');
      await b.page.click('#ready'); await a.page.waitForSelector('#start:not([disabled])'); await a.page.click('#start'); await Promise.all([begun(a.page), begun(b.page)]); await ice(a.page, 'together');
      // Both at once and straight away: a bear that only stands there goes down with its ice within a minute, and that ends the game for two.
      const menu = async () => {
        await a.page.keyboard.press('Escape'); await a.page.waitForSelector('#pause:not([hidden])'); check(await a.page.isVisible('#volume') && await a.page.isVisible('#leave'), 'together: Escape opens the menu, with the volume and the way out'); await shot(a.page, 'menu'); await a.page.click('#back'); check(!(await a.page.isVisible('#menu')), 'together: back to the game');
      }, walk = async () => {
        const spot = () => b.page.evaluate(() => { const g = window.game, w = g.pilot.world.bears[g.room.slots.findIndex((s) => (s.player ?? s.id ?? s) === g.me)] ?? g.pilot.world.bears[1]; return [w.x, w.z]; });
        const from = await spot(), far = async () => { const to = await spot(); return Math.hypot(to[0] - from[0], to[1] - from[1]); }; await b.page.evaluate(() => window.game.press(['KeyW']));
        // In software a picture may take seconds, and the game only goes on a quarter of a second for each.
        let way = 0; for (const until = Date.now() + 120_000; way < 1.5 && Date.now() < until; way = await far()) await b.page.waitForTimeout(400); check(way >= 1.5, 'together: a bear walks', { from, way, ...(await b.page.evaluate(() => { const g = window.game, w = g.pilot.world; return { phase: g.room.phase, tick: w.tick, out: w.out, frames: g.graphics.frames }; })) }); await b.page.evaluate(() => window.game.press([]));
      }; await Promise.all([menu(), walk()]);
      // The device goes away: the page comes back by itself, with the same bear.
      const id = await b.page.evaluate(() => window.game.me), again = b.page.waitForEvent('load', { timeout: 60_000 }); await b.page.evaluate(() => window.__graphics.lose()); await again; await drawn(b.page); await begun(b.page);
      check(await b.page.evaluate(() => window.game.me) === id, 'together: the same bear after the graphics were lost'); check((await state(b.page)).backend === 'webgpu', 'together: WebGPU again after the loss');
      await shot(a.page, 'together'); await clean(a, 'together'); } finally { await other.close(); }
    });
    part('to the end', async (browser) => {
      const end = await serve(late); try {
        const at = await open(browser, end.url + '/?debug&backend=webgpu', { size: { width: 960, height: 540 } }), { page } = at; await drawn(page); await enter(page, 'Nora'); await page.click('#start:not([disabled])'); await begun(page); await ice(page, 'to the end'); await shot(page, 'late');
        // This window is wide enough for the menu to stand beside the picture, which changes the camera.
        const shape = await page.evaluate(() => { const c = window.game.camera; return [c.projectionMatrix.elements[5] / c.projectionMatrix.elements[0], innerWidth / innerHeight]; }); check(Math.abs(shape[0] - shape[1]) < 0.01, 'to the end: the picture is not squeezed', shape);
        await page.keyboard.down('Space');
        await page.waitForSelector('#results:not([hidden])', { timeout: 150_000 }); await page.keyboard.up('Space'); await page.waitForTimeout(500); check(await page.isVisible('#results'), 'to the end: letting go of the jump key does not leave the results'); check(await page.evaluate(() => document.getElementById('result-title').getBoundingClientRect().top >= 0), 'to the end: the outcome is in sight'); await shot(page, 'results'); check((await page.textContent('#result-title')).trim().length > 3, 'to the end: shows how it ended'); await page.click('#again'); await page.waitForSelector('#lobby:not([hidden])'); check(true, 'to the end: back to the lobby'); await clean(at, 'to the end');
      } finally { end.stop(); }
    });
    // The part with two players has two browsers already, so it runs by itself.
    const others = parts.splice(0).filter((p) => p.id !== 'together' || !parts.push(p)); others.reverse(); await Promise.all([1, 2].map(async () => { for (let p; (p = others.shift());) await p(); })); for (const p of parts) await p();
  } finally {
    const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
    await writeFile(join(folder, 'record.json'), JSON.stringify({ schema: 1, game: name, commit: git('rev-parse', 'HEAD'), changed: git('status', '--porcelain', '--', '.', '../common') !== '', graphics: gpu ? 'graphics card' : 'software', browser: version, failed, results, pictures }, null, 1));
    server.stop();
  }
  console.log(failed ? `${failed} failed` : 'All fine', `- ${folder}`); process.exitCode = failed ? 1 : 0;
}
