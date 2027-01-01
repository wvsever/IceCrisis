/** The browser checks of the engine, with the Playwright and the server of this game. */
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { launch as start, run } from '../../../arctic-engine/e2e/browser.ts';

export { demand, files, listen, options, seen, SOFTWARE, witness } from '../../../arctic-engine/e2e/browser.ts';
export const launch = (how) => start(chromium, how);
/** `root` is the game folder the server belongs to, and `before` are words for Node itself, `after` words for the server. */
export const serve = (root = '.', before = [], after = []) => run([...before, join(root, 'server/main.ts'), ...after]);
