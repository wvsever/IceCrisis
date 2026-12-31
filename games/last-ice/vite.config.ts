import { createReadStream, copyFileSync, mkdirSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** The approved models live with Arctic Leap. They are read from there, unchanged, so there is one copy in the repository. */
const MODELS = ['polar-bear-cub.glb', 'arctic-fish.glb', 'ice-floe-a.glb', 'iceberg.glb'];
const source = (file: string) => new URL(`../arctic-leap/game/public/models/${file}`, import.meta.url);
const models: Plugin = {
  name: 'approved-models',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const file = MODELS.find((m) => request.url?.split('?')[0] === `/models/${m}`);
      if (file) createReadStream(source(file)).pipe(response); else next();
    });
  },
  writeBundle(options) {
    mkdirSync(`${options.dir}/models`, { recursive: true });
    for (const m of MODELS) copyFileSync(source(m), `${options.dir}/models/${m}`);
  },
};
/** A plain deferred script also runs where the page has no origin of its own, such as a sandboxed frame. */
const classicScript: Plugin = {
  name: 'classic-script',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler: (html) => html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"') },
};

export default defineConfig({
  base: './',
  // The Arctic Engine lies outside the game, and uses the game's three.js.
  resolve: { dedupe: ['three'] },
  server: { fs: { allow: ['../..'] } },
  plugins: [models, classicScript],
  test: { include: ['tests/**/*.test.ts'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, modulePreload: false, rollupOptions: { output: { format: 'iife', entryFileNames: 'last-ice.js', assetFileNames: '[name][extname]' } } },
});
