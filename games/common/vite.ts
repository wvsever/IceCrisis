import type { Server } from 'node:http';
import { sharedModels } from '../../tools/assets/vite.ts';
import { developmentContent } from './content.ts';
import type { Mode } from './server/room.ts';
import { runRooms } from './server/host.ts';

const MODELS = ['polar-bear-cub.glb', 'iceberg.glb', 'arctic-fish.glb'];
interface Dev { httpServer: unknown }

/** What the two games on foot share in how they are built. */
export const common = (mode: Mode) => ({
  base: './',
  // The shared sources lie outside the game, so they are told where to find its packages.
  resolve: { dedupe: ['three'] },
  plugins: [developmentContent(), sharedModels(MODELS), {
    name: 'rooms',
    configureServer(server: Dev) { if (server.httpServer && !process.env.VITEST) { const http = server.httpServer as Server, stop = runRooms(http, mode); http.on('close', stop); } },
  }],
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1400, modulePreload: false as const },
});
