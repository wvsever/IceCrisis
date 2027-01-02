import { defineConfig } from 'vitest/config';
import { developmentContent } from '../../tools/assets/development-content.ts';
import { sharedModels } from '../../tools/assets/vite.ts';
import { MODELS } from './models.ts';

// A deployment says which commit it is of. Any other build is unstamped.
const sha = process.env.BUILD_COMMIT || 'unstamped', time = sha === 'unstamped' ? sha : new Date().toISOString();
const stamp = { name: 'stamp', transformIndexHtml: (html: string) => sha === 'unstamped' ? html : html.replace('<p id="development"', `<p id="build" title="${sha}">DEV build ${sha.slice(0, 7)}, ${time.slice(0, 16).replace('T', ' ')} UTC</p>\n      $&`) };

export default defineConfig({
  base: './',
  // The engine lies outside the game, so it is told where to find its packages.
  resolve: { dedupe: ['three'] },
  plugins: [developmentContent(), sharedModels(MODELS), stamp],
  define: { __BUILD__: JSON.stringify({ sha, time }) },
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1400, modulePreload: false },
  // Building a stage takes seconds. Files that run in one worker share the stages they have built, so a test may not change a stage or a global.
  test: { include: ['tests/**/*.test.ts'], pool: 'threads', isolate: false },
});
