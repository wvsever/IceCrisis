import type { Server } from 'node:http';
import type { Plugin } from 'vite';
import { developmentContent } from '../../tools/assets/development-content.ts';
import { sharedModels } from '../../tools/assets/vite.ts';
import { MODELS } from './models.ts';
import { defineConfig } from 'vitest/config';
import { runRooms } from '../../arctic-engine/server/host.ts';
import { MODE } from './server/mode.ts';
import { tryOut } from './src/sim/courses.ts';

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
  plugins: [developmentContent(), sharedModels(MODELS), races],
  test: { include: ['tests/**/*.test.ts'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, modulePreload: false },
});
