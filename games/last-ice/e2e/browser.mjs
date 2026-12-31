/** The browser checks of the engine, with the Playwright of this game. */
import { createRequire } from 'node:module';
import { files, launch as start, listen as hear } from '../../../arctic-engine/e2e/browser.ts';

export { options, seen, SOFTWARE, witness } from '../../../arctic-engine/e2e/browser.ts';
export const { chromium } = createRequire(import.meta.url)('playwright');
export const launch = (how) => start(chromium, how);
/** Serves a built game on a free port. */
export const serve = (folder = 'dist') => files(folder);
/** The page has no icon of its own, which Chrome asks for. */
export const listen = (page, tell, allow) => hear(page, tell, allow ? new RegExp(`favicon|404|${allow.source}`, allow.flags) : /favicon|404/);
