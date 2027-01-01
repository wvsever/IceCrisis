import { defineConfig } from 'vitest/config';
import { developmentContent } from '../../tools/assets/development-content.ts';
import { sharedModels } from '../../tools/assets/vite.ts';
import { MODELS } from './models.ts';

export default defineConfig({
  base: './',
  // The engine lies outside the game, so it is told where to find its packages.
  resolve: { dedupe: ['three'] },
  plugins: [developmentContent(), sharedModels(MODELS)],
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1400, modulePreload: false },
  test: { include: ['tests/**/*.test.ts'] },
});
