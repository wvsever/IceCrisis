/** The browser checks of the engine for the games on foot. Run from the folder of a game: its packages and its server are used. */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { launch as start, listen, run, witness } from '../../../arctic-engine/e2e/browser.ts';

export { demand, seen, SOFTWARE } from '../../../arctic-engine/e2e/browser.ts';
const { chromium } = createRequire(join(process.cwd(), 'package.json'))('@playwright/test');
export const launch = (gpu) => start(chromium, { gpu });
/** Waiting for the page, a button or a picture in software: a busy runner needs more than the usual 30 seconds. */
const PATIENCE = 120_000;
/** `at` is a seed and a second at which the match is met, played by computer bears. */
export const serve = (at) => run(at ? ['e2e/at.ts', ...at.map(String)] : ['server/main.ts'], { env: { GRACE_SECONDS: process.env.GRACE_SECONDS ?? '180' } });
/** A page that is watched, with everything that goes wrong in it. */
export async function open(browser, url, { size = { width: 1280, height: 720 }, before, context } = {}) {
  const c = context ?? await browser.newContext({ viewport: size }), page = await c.newPage(), problems = []; page.setDefaultTimeout(PATIENCE); await witness(page); if (before) await page.addInitScript(before);
  listen(page, (p) => problems.push(p)); await page.goto(url); return { page, context: c, problems };
}
export const drawn = (page, n = 4) => page.waitForFunction((k) => { const g = window.game?.graphics; if (g?.failure) throw new Error(g.failure); return g?.frames > k; }, n, { timeout: 150_000 });
