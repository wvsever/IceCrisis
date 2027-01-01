import type { Plugin } from 'vite';
import { developmentContent } from '../../tools/assets/development-content.ts';
import { sharedModels } from '../../tools/assets/vite.ts';
import { MODELS } from './models.ts';
import { defineConfig } from 'vitest/config';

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
  plugins: [developmentContent(), sharedModels(MODELS), classicScript],
  test: { include: ['tests/**/*.test.ts'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, modulePreload: false, rollupOptions: { output: { format: 'iife', entryFileNames: 'last-ice.js', assetFileNames: '[name][extname]' } } },
});
