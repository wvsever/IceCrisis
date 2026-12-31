import { copyFileSync, createReadStream, mkdirSync } from 'node:fs';
import type { Server } from 'node:http';
import { developmentContent } from './content.ts';
import type { Mode } from './server/room.ts';
import { runRooms } from './server/host.ts';

/** The approved models live with Arctic Leap. They are read from there, unchanged, so there is one copy in the repository. */
const MODELS = ['polar-bear-cub.glb', 'iceberg.glb', 'arctic-fish.glb'], source = (file: string) => new URL(`../arctic-leap/game/public/models/${file}`, import.meta.url);
interface Dev { middlewares: { use(f: (request: { url?: string }, response: NodeJS.WritableStream, next: () => void) => void): unknown }; httpServer: unknown }

/** What the two games on foot share in how they are built. */
export const common = (mode: Mode) => ({
  base: './',
  // The shared sources lie outside the game, so they are told where to find its packages.
  resolve: { dedupe: ['three'] },
  plugins: [developmentContent(), {
    name: 'approved-models',
    configureServer(server: Dev) { server.middlewares.use((request, response, next) => { const file = MODELS.find((m) => request.url?.split('?')[0] === `/models/${m}`); if (file) createReadStream(source(file)).pipe(response); else next(); }); if (server.httpServer && !process.env.VITEST) { const http = server.httpServer as Server, stop = runRooms(http, mode); http.on('close', stop); } },
    writeBundle(options: { dir?: string }) { mkdirSync(`${options.dir}/models`, { recursive: true }); for (const m of MODELS) copyFileSync(source(m), `${options.dir}/models/${m}`); },
  }],
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1400, modulePreload: false as const },
});
