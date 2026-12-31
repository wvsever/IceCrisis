/** Gives a game the models it asks for, in its development server and in its build. Used from the Vite file of the game. */
import { copyFileSync, createReadStream, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The models live with Arctic Leap. They are read from there, unchanged, so there is one copy in the repository. */
const FOLDER = new URL('../../games/arctic-leap/game/public/models/', import.meta.url);
type Handler = (request: { url?: string | undefined }, response: NodeJS.WritableStream, next: () => void) => void;

/** A Vite plugin. Each of `files`, such as `iceberg.glb`, is found at `models/` beside the page. */
export function sharedModels(files: readonly string[]) {
  const source = (file: string) => fileURLToPath(new URL(file, FOLDER));
  return {
    name: 'shared-models',
    configureServer(server: { middlewares: { use(handler: Handler): unknown } }) {
      server.middlewares.use((request, response, next) => { const path = request.url?.split('?')[0], file = files.find((f) => path === `/models/${f}`); if (file) createReadStream(source(file)).pipe(response); else next(); });
    },
    writeBundle(options: { dir?: string | undefined }) { mkdirSync(`${options.dir}/models`, { recursive: true }); for (const f of files) copyFileSync(source(f), `${options.dir}/models/${f}`); },
  };
}
