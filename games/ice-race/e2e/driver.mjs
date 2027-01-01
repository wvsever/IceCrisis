/** What the checks of Ice Race bring along into a page and onto the server. */
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

/** The rules and the simple driver of the game as one script for a page, under `window.__sim`. */
export async function sim() {
  const entry = fileURLToPath(new URL('./sim.ts', import.meta.url));
  const [out] = [await build({ configFile: false, publicDir: false, logLevel: 'silent', build: { write: false, minify: false, lib: { entry, formats: ['iife'], name: '__sim', fileName: 'sim' } } })].flat();
  return out.output[0].code;
}

/** Makes the draws of lots on the server come out the same every time: words for Node, before the server's own file. */
export const SAME_LOTS = ['--import', `data:text/javascript,${encodeURIComponent("import c from 'node:crypto'; import { syncBuiltinESMExports } from 'node:module'; let s = 7; c.randomInt = (a, b) => { if (b === undefined) [a, b] = [0, a]; s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return a + Math.floor((s / 2 ** 32) * (b - a)); }; syncBuiltinESMExports();")}`];
