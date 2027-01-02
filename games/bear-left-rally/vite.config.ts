import { defineConfig } from 'vitest/config';
import { developmentContent } from '../../tools/assets/development-content.ts';
import { sharedModels } from '../../tools/assets/vite.ts';
import { MODELS } from './models.ts';

// A deployment says which commit it is of. Any other build is unstamped.
const sha = process.env.BUILD_COMMIT || 'unstamped', time = sha === 'unstamped' ? sha : new Date().toISOString();
const stamp = { name: 'stamp', transformIndexHtml: (html: string) => sha === 'unstamped' ? html : html.replace('<p id="development"', `<p id="build" title="${sha}">DEV build ${sha.slice(0, 7)}, ${time.slice(0, 16).replace('T', ' ')} UTC</p>\n      $&`) };

/** The files that drive every stage first. Without times from an earlier run Vitest begins with the largest file, so these short ones came last, while CPUs stood idle. */
class LongestFirst { sort<T extends { moduleId: string }>(files: T[]) { const drives = (f: T) => Number(/medals-\d\.test\.ts$/.test(f.moduleId)); return [...files].sort((a, b) => drives(b) - drives(a) || a.moduleId.localeCompare(b.moduleId)); } shard<T>(files: T[]) { return files; } }

export default defineConfig({
  base: './',
  // The engine lies outside the game, so it is told where to find its packages.
  resolve: { dedupe: ['three'] },
  plugins: [developmentContent(), sharedModels(MODELS), stamp],
  define: { __BUILD__: JSON.stringify({ sha, time }) },
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1400, modulePreload: false },
  // Building a stage takes seconds. Files that run in one worker share the stages they have built, so a test may not change a stage or a global.
  // A test may build a stage and drive it to the end, which takes some seconds on a busy machine: the same limit for all as the medals have.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000, pool: 'threads', isolate: false, maxWorkers: '100%', sequence: { sequencer: LongestFirst } },
});
