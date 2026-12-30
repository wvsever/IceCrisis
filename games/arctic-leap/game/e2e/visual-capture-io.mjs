/** Node-only operations for opt-in Playwright captures. Keep the game TS
 * configuration browser-oriented, as with runtime-evidence.mjs. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

export { mkdir, readFile, writeFile, join };
export const environment = process.env;
export function checkoutHead() {
  return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}
