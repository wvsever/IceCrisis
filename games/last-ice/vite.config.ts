import type { Plugin } from 'vite';
import { sharedModels } from '../../tools/assets/vite.ts';
import { defineConfig } from 'vitest/config';

const MODELS = ['polar-bear-cub.glb', 'arctic-fish.glb', 'ice-floe-a.glb', 'iceberg.glb'];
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
  plugins: [sharedModels(MODELS), classicScript],
  test: { include: ['tests/**/*.test.ts'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, modulePreload: false, rollupOptions: { output: { format: 'iife', entryFileNames: 'last-ice.js', assetFileNames: '[name][extname]' } } },
});
