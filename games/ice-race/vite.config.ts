import { copyFileSync, createReadStream, mkdirSync } from 'node:fs';
import type { Server } from 'node:http';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { runRooms } from '../../arctic-engine/server/host.ts';
import { MODE } from './server/mode.ts';
import { tryOut } from './src/sim/courses.ts';

/** The approved models live with Arctic Leap. They are read from there, unchanged, so there is one copy in the repository. */
const MODELS = ['polar-bear-cub.glb', 'ice-floe-a.glb', 'iceberg.glb', 'arctic-fish.glb'];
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
/** `npm run dev` also runs the races. */
const races: Plugin = {
  name: 'races',
  apply: (_, env) => env.command === 'serve' && !process.env.VITEST,
  configureServer(server) { if (process.env.VITE_ICE_RACE_TRIALS) tryOut(); if (server.httpServer) { const stop = runRooms(server.httpServer as Server, MODE); server.httpServer.on('close', stop); } },
};

export default defineConfig({
  base: './',
  // The Arctic Engine lies outside the game, and uses the game's three.js.
  resolve: { dedupe: ['three'] },
  server: { fs: { allow: ['../..'] } },
  plugins: [models, races],
  test: { include: ['tests/**/*.test.ts'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, modulePreload: false },
});
