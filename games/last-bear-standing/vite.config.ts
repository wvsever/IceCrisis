import type { Server } from 'node:http';
import { defineConfig } from 'vitest/config';
import { runRooms } from '../../arctic-engine/server/host.ts';
import { developmentContent } from '../../tools/assets/development-content.ts';
import { sharedModels } from '../../tools/assets/vite.ts';
import { MODE } from './server/mode.ts';

const MODELS = ['polar-bear-cub.glb', 'iceberg.glb', 'arctic-fish.glb'];
/** The rooms of the game, in the development server. */
const rooms = { name: 'rooms', configureServer(server: { httpServer: unknown }) { if (server.httpServer && !process.env.VITEST) { const http = server.httpServer as Server, stop = runRooms(http, MODE); http.on('close', stop); } } };

export default defineConfig({
  base: './',
  // The engine lies outside the game, so it is told where to find its packages.
  resolve: { dedupe: ['three'] },
  plugins: [developmentContent(), sharedModels(MODELS), rooms],
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1400, modulePreload: false },
  test: { include: ['tests/**/*.test.ts'] },
});
